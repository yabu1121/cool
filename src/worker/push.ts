import type { Hono } from "hono";
import { and, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { noticeReads, notices, PUSH_ENVIRONMENTS, pushDevices, type NoticeKind } from "./db/schema";
import { currentUser } from "./auth";
import { signEs256 } from "./apple";
import { unreadCount } from "./notices";

// プッシュ通知。端末の登録（/api/push/*）と、お知らせを APNs で届けること（cron から毎時）

type PushEnv = Env & {
	APNS_KEY_ID?: string;
	APNS_PRIVATE_KEY?: string;
	APPLE_TEAM_ID?: string;
	APPLE_APP_BUNDLE_ID?: string;
};

type Deps = {
	authorKeyOf: (deviceId: string) => Promise<string>;
};

const db = (env: Env) => drizzle(env.DB);

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;
// APNs の端末トークン（16進）。今は64文字だが、長さは決まっていないので幅を持たせる
const TOKEN = /^[0-9a-f]{64,200}$/;
const TEAM_ID = "RXR97CY9GS";
const BUNDLE_ID = "net.y4bu.cool";
// APNs の JWT は20分〜60分で作り直す決まり
const JWT_TTL_S = 50 * 60;
// 1回に読むお知らせ。件数は「ほか n件」に使うだけなので多くは要らない
const PENDING_MAX = 20;
const QUIET_FROM = 23;
const QUIET_UNTIL = 8;

const isEnvironment = (v: unknown): v is (typeof PUSH_ENVIRONMENTS)[number] => typeof v === "string" && (PUSH_ENVIRONMENTS as readonly string[]).includes(v);
const flag = (v: unknown) => v !== false;

export const mountPush = (app: Hono<{ Bindings: PushEnv }>, deps: Deps) => {
	app.post("/api/push/register", async (c) => {
		const input = await c.req.json<{ deviceId?: unknown; token?: unknown; environment?: unknown; prefs?: Record<string, unknown> }>().catch(() => null);
		const deviceId = typeof input?.deviceId === "string" && DEVICE_ID.test(input.deviceId) ? input.deviceId : null;
		const token = typeof input?.token === "string" && TOKEN.test(input.token) ? input.token : null;
		if (!deviceId || !token || !isEnvironment(input?.environment)) return c.json({ error: "端末が分かりません" }, 400);
		const prefs = input?.prefs ?? {};
		const u = await currentUser(c.env, c.req.raw.headers);
		const values = {
			token,
			environment: input.environment,
			authorKey: await deps.authorKeyOf(deviceId),
			// ログアウトして登録し直したら、その人あてのお知らせはもう届けない
			userId: u?.id ?? null,
			reaction: flag(prefs.reaction),
			ranking: flag(prefs.ranking),
			admin: flag(prefs.admin),
			quiet: flag(prefs.quiet),
			updatedAt: new Date(),
		};
		await db(c.env).batch([
			// 同じトークンがほかの端末 ID に残っていたら外す（入れ直しで端末 ID が変わったとき）
			db(c.env)
				.delete(pushDevices)
				.where(and(eq(pushDevices.token, token), ne(pushDevices.deviceId, deviceId))),
			// 初めての端末は、登録したときから先のお知らせだけを送る（pushed_at は既定の今）
			db(c.env)
				.insert(pushDevices)
				.values({ deviceId, ...values })
				.onConflictDoUpdate({ target: pushDevices.deviceId, set: values }),
		]);
		return c.json({ ok: true });
	});

	app.post("/api/push/unregister", async (c) => {
		const input = await c.req.json<{ deviceId?: unknown }>().catch(() => null);
		const deviceId = typeof input?.deviceId === "string" && DEVICE_ID.test(input.deviceId) ? input.deviceId : null;
		if (!deviceId) return c.json({ error: "端末が分かりません" }, 400);
		await db(c.env).delete(pushDevices).where(eq(pushDevices.deviceId, deviceId));
		return c.json({ ok: true });
	});
};

export const pushEnabled = (env: PushEnv) => !!env.APNS_KEY_ID && !!env.APNS_PRIVATE_KEY;

let apnsJwt: { value: string; until: number } | null = null;
const apnsToken = async (env: PushEnv) => {
	const now = Math.floor(Date.now() / 1000);
	if (apnsJwt && apnsJwt.until > now) return apnsJwt.value;
	const value = await signEs256(env.APNS_PRIVATE_KEY as string, env.APNS_KEY_ID as string, { iss: env.APPLE_TEAM_ID || TEAM_ID, iat: now });
	apnsJwt = { value, until: now + JWT_TTL_S };
	return value;
};

// 日本時間で夜（23:00〜8:00）か
export const isQuietHour = (at: Date) => {
	const hour = (at.getUTCHours() + 9) % 24;
	return hour >= QUIET_FROM || hour < QUIET_UNTIL;
};

type Device = typeof pushDevices.$inferSelect;

// この端末にまだ送っていない、読んでいないお知らせ（新しい順）
const pendingFor = async (env: Env, d: Device, keys: string[]) => {
	const kinds = (["reaction", "ranking"] as const).filter((k) => d[k]);
	const mine = kinds.length > 0 ? and(inArray(notices.recipient, keys), inArray(notices.kind, kinds)) : undefined;
	const everyone = d.admin ? and(isNull(notices.recipient), eq(notices.kind, "admin" as NoticeKind)) : undefined;
	const which = mine && everyone ? or(mine, everyone) : (mine ?? everyone);
	if (!which) return [];
	return db(env)
		.select({ id: notices.id, kind: notices.kind, title: notices.title, momentId: notices.momentId })
		.from(notices)
		.where(
			and(
				which,
				gt(notices.createdAt, d.pushedAt),
				sql`not exists (select 1 from ${noticeReads} r where r.notice_id = ${notices.id} and r.reader_key in ${keys})`,
			),
		)
		.orderBy(desc(notices.createdAt), desc(notices.id))
		.limit(PENDING_MAX);
};

// 1端末に1通。いちばん新しいお知らせを出し、ほかは件数だけ添える。数字のバッジは未読の数
const sendOne = async (env: PushEnv, d: Device, items: { id: number; kind: NoticeKind; title: string; momentId: number | null }[], badge: number) => {
	const [top] = items;
	const host = d.environment === "production" ? "api.push.apple.com" : "api.sandbox.push.apple.com";
	const payload = {
		aps: {
			alert: { title: "cool", body: items.length > 1 ? `${top.title}（ほか ${items.length - 1}件）` : top.title },
			badge,
			sound: "default",
			"thread-id": top.kind,
		},
		noticeId: top.id,
		momentId: top.momentId ?? undefined,
	};
	return fetch(`https://${host}/3/device/${d.token}`, {
		method: "POST",
		headers: {
			authorization: `bearer ${await apnsToken(env)}`,
			"apns-topic": env.APPLE_APP_BUNDLE_ID || BUNDLE_ID,
			"apns-push-type": "alert",
			"apns-priority": "10",
			"content-type": "application/json",
		},
		body: JSON.stringify(payload),
	});
};

// cron から毎時。お知らせを作ったあと（ランキング入りなど）に呼ぶ。送った数を返す
export const sendPushes = async (env: PushEnv, now = new Date()) => {
	if (!pushEnabled(env)) return 0;
	const quietNow = isQuietHour(now);
	const devices = await db(env).select().from(pushDevices);
	let sent = 0;
	for (const d of devices) {
		// 夜は送らない。pushed_at を進めないので、朝の回にまとめて届く
		if (d.quiet && quietNow) continue;
		const keys = d.userId ? [d.authorKey, `user:${d.userId}`] : [d.authorKey];
		const items = await pendingFor(env, d, keys);
		if (items.length === 0) continue;
		const res = await sendOne(env, d, items, await unreadCount(env, keys)).catch((e) => {
			console.error("apns", e);
			return null;
		});
		if (!res) continue;
		if (res.ok) {
			sent += 1;
			await db(env).update(pushDevices).set({ pushedAt: now }).where(eq(pushDevices.deviceId, d.deviceId));
			continue;
		}
		const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? "";
		// アプリを消した・トークンが古い端末は外す。ほかの失敗は次の回に送り直す
		if (res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" || reason === "DeviceTokenNotForTopic") {
			await db(env).delete(pushDevices).where(eq(pushDevices.deviceId, d.deviceId));
		} else {
			console.error("apns", res.status, reason);
		}
	}
	return sent;
};
