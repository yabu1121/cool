import type { Context, Hono } from "hono";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { noticeReads, notices, releases } from "./db/schema";
import { currentUser } from "./auth";

// お知らせ（あなたへ：リアクション・ランキング入り、運営から）と、新しくなったこと（リリースノート）

type Bindings = Env & { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };

type Deps = {
	authorKeyOf: (deviceId: string) => Promise<string>;
	weekStart: () => Date;
};

const db = (env: Env) => drizzle(env.DB);

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;
const LIST_SIZE = 50;
// 全員あてのお知らせは、出てから30日までを「未読」と数える（あとから使い始めた人に、古いものが全部未読で出ないように）
const BROADCAST_UNREAD_MS = 30 * 86400000;
const TITLE_MAX = 100;
const BODY_MAX = 2000;
const VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/;
const ITEMS_MAX = 20;

// この人あてのお知らせを見分ける鍵。端末から作った切り抜きの鍵と、ログイン中ならそのユーザー
const readerKeys = async (c: { env: Bindings; req: { raw: Request } }, deviceId: string, deps: Deps) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	const device = await deps.authorKeyOf(deviceId);
	// 既読は、ログイン中ならユーザーに付ける（別の端末でも既読になるように）
	return { keys: u ? [device, `user:${u.id}`] : [device], main: u ? `user:${u.id}` : device };
};

type NoticeRow = typeof notices.$inferSelect;

const toItem = (n: NoticeRow, read: boolean) => {
	let data: Record<string, unknown> = {};
	try {
		data = JSON.parse(n.data) as Record<string, unknown>;
	} catch {
		// 壊れていても1行は出す
	}
	return { id: n.id, kind: n.kind, title: n.title, body: n.body, createdAt: n.createdAt, read, momentId: n.momentId ?? undefined, ...data };
};

const mine = (keys: string[]) => or(inArray(notices.recipient, keys), isNull(notices.recipient));
const hiddenBy = (keys: string[]) =>
	sql`exists (select 1 from ${noticeReads} r where r.notice_id = ${notices.id} and r.hidden = 1 and r.reader_key in ${keys})`;
const readBy = (keys: string[]) =>
	sql<number>`(exists (select 1 from ${noticeReads} r where r.notice_id = ${notices.id} and r.reader_key in ${keys}) or (${notices.recipient} is null and ${notices.createdAt} < ${Math.floor((Date.now() - BROADCAST_UNREAD_MS) / 1000)}))`;

const unreadCount = async (env: Env, keys: string[]) => {
	const [row] = await db(env)
		.select({ n: sql<number>`count(*)` })
		.from(notices)
		.where(and(mine(keys), sql`not ${hiddenBy(keys)}`, sql`not ${readBy(keys)}`));
	return Number(row?.n ?? 0);
};

export const mountNotices = (app: Hono<{ Bindings: Bindings }>, deps: Deps) => {
	const device = (v: unknown) => (typeof v === "string" && DEVICE_ID.test(v) ? v : null);

	app.get("/api/notices", async (c) => {
		const deviceId = device(c.req.query("deviceId"));
		if (!deviceId) return c.json({ error: "端末が分かりません" }, 400);
		const filter = c.req.query("kind");
		const { keys } = await readerKeys(c, deviceId, deps);
		const kindFilter = filter === "you" ? inArray(notices.kind, ["reaction", "ranking"]) : filter === "admin" ? eq(notices.kind, "admin") : undefined;
		const [rows, unread] = await Promise.all([
			db(c.env)
				.select({ n: notices, read: readBy(keys) })
				.from(notices)
				.where(and(mine(keys), kindFilter, sql`not ${hiddenBy(keys)}`))
				.orderBy(desc(notices.createdAt), desc(notices.id))
				.limit(LIST_SIZE),
			unreadCount(c.env, keys),
		]);
		return c.json({ items: rows.map((r) => toItem(r.n, Boolean(r.read))), unread });
	});

	app.get("/api/notices/unread", async (c) => {
		const deviceId = device(c.req.query("deviceId"));
		if (!deviceId) return c.json({ error: "端末が分かりません" }, 400);
		const { keys } = await readerKeys(c, deviceId, deps);
		return c.json({ unread: await unreadCount(c.env, keys) });
	});

	const mark = async (c: Context<{ Bindings: Bindings }>, hidden: boolean) => {
		const input = await c.req.json<{ deviceId?: unknown; ids?: unknown; id?: unknown }>().catch(() => null);
		const deviceId = device(input?.deviceId);
		if (!deviceId) return c.json({ error: "端末が分かりません" }, 400);
		const { keys, main } = await readerKeys(c, deviceId, deps);
		const given = hidden ? [input?.id] : input?.ids;
		const wanted = Array.isArray(given) ? given.filter((v): v is number => Number.isInteger(v)).slice(0, LIST_SIZE * 2) : null;
		if (hidden && (!wanted || wanted.length === 0)) return c.json({ error: "お知らせが分かりません" }, 400);
		// 自分に見えるものだけに付ける（ids を省くと、見えている未読を全部）
		const targets = await db(c.env)
			.select({ id: notices.id })
			.from(notices)
			.where(and(mine(keys), wanted ? inArray(notices.id, wanted.length > 0 ? wanted : [-1]) : undefined))
			.orderBy(desc(notices.createdAt))
			.limit(500);
		if (targets.length > 0) {
			await db(c.env)
				.insert(noticeReads)
				.values(targets.map((t) => ({ noticeId: t.id, readerKey: main, hidden })))
				.onConflictDoUpdate({ target: [noticeReads.noticeId, noticeReads.readerKey], set: hidden ? { hidden: true } : { readerKey: main } });
		}
		return c.json({ ok: true, unread: await unreadCount(c.env, keys) });
	};
	app.post("/api/notices/read", (c) => mark(c, false));
	app.post("/api/notices/hide", (c) => mark(c, true));

	app.get("/api/releases", async (c) => {
		const rows = await db(c.env).select().from(releases).orderBy(desc(releases.publishedAt), desc(releases.id)).limit(100);
		return c.json({
			releases: rows.map((r) => {
				let items: string[] = [];
				try {
					items = JSON.parse(r.items) as string[];
				} catch {
					// 壊れていたら箇条書きなし
				}
				return { version: r.version, title: r.title, items, publishedAt: r.publishedAt };
			}),
		});
	});

	// ここから下は /admin から（鍵の確かめは index.ts の /api/admin/* で済んでいる）
	const text = (v: unknown, max: number) => (typeof v === "string" && v.trim().length > 0 && v.length <= max ? v.trim() : null);

	app.get("/api/admin/notices", async (c) => {
		const rows = await db(c.env).select().from(notices).where(isNull(notices.recipient)).orderBy(desc(notices.createdAt)).limit(100);
		return c.json({ items: rows.map((n) => toItem(n, false)) });
	});

	app.post("/api/admin/notices", async (c) => {
		const input = await c.req.json<{ title?: unknown; body?: unknown }>().catch(() => null);
		const title = text(input?.title, TITLE_MAX);
		const body = input?.body == null || input.body === "" ? "" : text(input.body, BODY_MAX);
		if (!title || body === null) return c.json({ error: "題と本文を確かめてください" }, 400);
		const [row] = await db(c.env).insert(notices).values({ recipient: null, kind: "admin", title, body }).returning();
		return c.json({ item: toItem(row, false) });
	});

	app.delete("/api/admin/notices/:id", async (c) => {
		const id = Number(c.req.param("id"));
		if (!Number.isInteger(id)) return c.json({ error: "お知らせが分かりません" }, 400);
		await db(c.env)
			.delete(notices)
			.where(and(eq(notices.id, id), isNull(notices.recipient)));
		return c.json({ ok: true });
	});

	// 新しくなったことを出す。「運営から」にも1件流す
	app.post("/api/admin/releases", async (c) => {
		const input = await c.req.json<{ version?: unknown; title?: unknown; items?: unknown }>().catch(() => null);
		const version = typeof input?.version === "string" && VERSION.test(input.version.trim()) ? input.version.trim() : null;
		const title = text(input?.title, TITLE_MAX);
		const items = Array.isArray(input?.items) ? input.items.map((v) => text(v, 200)).filter((v): v is string => v !== null) : [];
		if (!version || !title || items.length === 0 || items.length > ITEMS_MAX) return c.json({ error: "版・題・変わったことを確かめてください" }, 400);
		const [have] = await db(c.env).select({ id: releases.id }).from(releases).where(eq(releases.version, version)).limit(1);
		if (have) return c.json({ error: "この版はもう出しています" }, 409);
		await db(c.env).batch([
			db(c.env)
				.insert(releases)
				.values({ version, title, items: JSON.stringify(items) }),
			db(c.env)
				.insert(notices)
				.values({
					recipient: null,
					kind: "admin",
					title: `新しくなったこと ${version}：${title}`,
					body: items.map((i) => `・${i}`).join("\n"),
					data: JSON.stringify({ release: version }),
				}),
		]);
		return c.json({ ok: true });
	});
};
