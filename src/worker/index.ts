import { Hono } from "hono";
import { and, count, desc, eq, inArray, max, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { user, verification } from "./db/auth-schema";
import { chunksForD1 } from "./db/chunks";
import {
	DELETE_REASONS,
	EVENT_NAMES,
	pushDevices,
	contacts,
	events,
	likes,
	notices,
	pendingDeletions,
	MOMENT_KINDS,
	moments,
	REACTIONS,
	reports,
	shelfItems,
	shelves,
	type EventName,
	songs,
	songVideos,
	type MomentKind,
	type Reaction,
} from "./db/schema";
import { appleClientSecret, appleWebEnabled, createAuth, currentUser, googleEnabled, loginOrigin } from "./auth";
import { isBot } from "./bots";
import type { CardJob } from "./card-worker";
import { lineOf } from "./client-key";
import { lookupSong, mostPlayedIds, searchSongs } from "./itunes";
import { makeRankingNotices, mountNotices, noteReaction } from "./notices";
import { mountMove } from "./move";
import { mountPush, sendPushes } from "./push";
import { mountShare } from "./share";
import { refreshVideos } from "./refresh-videos";
import { notifySlack, retrySlack, slackText } from "./slack";
import {
	checkPastedVideo,
	classifyVideo,
	fetchVideoDetails,
	fetchVideoInfo,
	listedSongs,
	parseYoutubeLink,
	searchVideos,
	songQueryFromVideo,
	usableVideo,
	type VideoCandidate,
} from "./youtube";

type Bindings = Env & {
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	SELF_EMAILS?: string;
	APPLE_SERVICE_ID?: string;
	APPLE_TEAM_ID?: string;
	APPLE_KEY_ID?: string;
	APPLE_PRIVATE_KEY?: string;
	APPLE_APP_BUNDLE_ID?: string;
	APNS_KEY_ID?: string;
	APNS_PRIVATE_KEY?: string;
	REVIEW_EMAIL?: string;
	REVIEW_PASSWORD?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

app.use("/api/*", async (c, next) => {
	await next();
	c.header("X-Content-Type-Options", "nosniff");
	c.header("X-Frame-Options", "DENY");
	c.header("Referrer-Policy", "strict-origin-when-cross-origin");
	c.header("Cache-Control", c.res.headers.get("Cache-Control") ?? "no-store");
});

app.on(["GET", "POST"], "/api/auth/*", async (c) =>
	createAuth(c.env, { appleSecret: await appleClientSecret(c.env), origin: loginOrigin(c.env, c.req.url) }).handler(c.req.raw),
);

// 審査用のログイン。App Store の審査の人は Google・Apple のアカウントで入れないので、決まったメールとパスワードで1つのアカウントにだけ入れる。
// 秘密（REVIEW_EMAIL・REVIEW_PASSWORD）を置いたときだけ開く。パスワードは推しにくい長さを求める
const REVIEW_PASSWORD_MIN = 16;
const REVIEW_NAME = "審査用";
const reviewEnabled = (env: Bindings) => !!env.REVIEW_EMAIL && (env.REVIEW_PASSWORD?.length ?? 0) >= REVIEW_PASSWORD_MIN;

app.get("/api/auth-config", (c) => c.json({ google: googleEnabled(c.env), apple: appleWebEnabled(c.env), review: reviewEnabled(c.env) }));

const APP_STATE = /^[A-Za-z0-9_-]{16,64}$/;
const APP_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const APP_COOKIE = "cool_app";
const APP_CODE_TTL = 3 * 60 * 1000;

const base64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

const readCookie = (header: string | undefined, name: string) =>
	(header ?? "")
		.split(";")
		.map((v) => v.trim())
		.find((v) => v.startsWith(`${name}=`))
		?.slice(name.length + 1);

const appCookie = (url: string, value: string, maxAge: number) =>
	`${APP_COOKIE}=${value}; Path=/app; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.startsWith("https:") ? "; Secure" : ""}`;

app.get("/app/login", async (c) => {
	const state = c.req.query("state") ?? "";
	const challenge = c.req.query("challenge") ?? "";
	if (!APP_STATE.test(state) || !APP_CHALLENGE.test(challenge) || !googleEnabled(c.env)) return c.text("ログインを始められませんでした", 400);
	const res = await createAuth(c.env, { origin: loginOrigin(c.env, c.req.url) }).api.signInSocial({
		body: { provider: "google", callbackURL: `/app/done?state=${state}`, errorCallbackURL: `/app/done?state=${state}&error=1` },
		headers: c.req.raw.headers,
		asResponse: true,
	});
	const data = (await res.json().catch(() => null)) as { url?: string } | null;
	if (!data?.url) return c.text("ログインを始められませんでした", 502);
	const out = new Headers({ Location: data.url, "Cache-Control": "no-store" });
	for (const cookie of res.headers.getSetCookie()) out.append("Set-Cookie", cookie);
	out.append("Set-Cookie", appCookie(c.req.url, `${state}.${challenge}`, 600));
	return new Response(null, { status: 302, headers: out });
});

app.get("/app/done", async (c) => {
	const state = c.req.query("state") ?? "";
	if (!APP_STATE.test(state)) return c.text("ログインできませんでした", 400);
	const [cookieState, challenge] = (readCookie(c.req.header("Cookie"), APP_COOKIE) ?? "").split(".");
	const back = new URL("cool://auth");
	back.searchParams.set("state", state);
	const headers = new Headers({ "Cache-Control": "no-store" });
	headers.append("Set-Cookie", appCookie(c.req.url, "", 0));
	let code: string | null = null;
	if (!c.req.query("error") && cookieState === state && challenge && APP_CHALLENGE.test(challenge)) {
		const ott = await createAuth(c.env)
			.api.generateOneTimeToken({ headers: c.req.raw.headers })
			.catch(() => null);
		if (ott?.token) {
			code = base64url(crypto.getRandomValues(new Uint8Array(32)));
			const now = new Date();
			await db(c.env)
				.insert(verification)
				.values({
					id: crypto.randomUUID(),
					identifier: `app-code:${code}`,
					value: JSON.stringify({ ott: ott.token, challenge }),
					expiresAt: new Date(now.getTime() + APP_CODE_TTL),
					createdAt: now,
					updatedAt: now,
				});
		}
	}
	if (code) back.searchParams.set("code", code);
	else back.searchParams.set("error", "1");
	headers.set("Location", back.toString());
	return new Response(null, { status: 302, headers });
});

app.post("/api/app/exchange", async (c) => {
	const input = await c.req.json<{ code?: unknown; verifier?: unknown }>().catch(() => null);
	const code = typeof input?.code === "string" ? input.code : "";
	const verifier = typeof input?.verifier === "string" ? input.verifier : "";
	if (!/^[A-Za-z0-9_-]{43}$/.test(code) || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) return c.json({ error: "ログインできませんでした" }, 400);
	const [row] = await db(c.env)
		.delete(verification)
		.where(eq(verification.identifier, `app-code:${code}`))
		.returning();
	if (!row || row.expiresAt.getTime() < Date.now()) return c.json({ error: "ログインできませんでした" }, 400);
	const { ott, challenge } = JSON.parse(row.value) as { ott: string; challenge: string };
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
	if (!sameText(base64url(digest), challenge)) return c.json({ error: "ログインできませんでした" }, 400);
	const session = await createAuth(c.env)
		.api.verifyOneTimeToken({ body: { token: ott } })
		.catch(() => null);
	if (!session?.session?.token) return c.json({ error: "ログインできませんでした" }, 400);
	return c.json({ token: session.session.token });
});

app.post("/api/app/review-login", async (c) => {
	if (!reviewEnabled(c.env)) return c.json({ error: "見つかりません" }, 404);
	// 書き込みの枠（1分20回）より狭く、パスワードを試せる回数を絞る
	const { success } = await c.env.POST_LIMIT.limit({ key: `review:${clientKey((n) => c.req.header(n))}` });
	if (!success) return c.json(TOO_MANY, 429);
	const input = await c.req.json<{ email?: unknown; password?: unknown }>().catch(() => null);
	const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
	const password = typeof input?.password === "string" ? input.password : "";
	const want = (c.env.REVIEW_EMAIL as string).trim().toLowerCase();
	// 両方を必ず比べる（どちらが違ったかを時間で分からせない）
	const okEmail = sameText(email, want);
	const okPassword = sameText(password, c.env.REVIEW_PASSWORD as string);
	if (!okEmail || !okPassword) return c.json({ error: "メールアドレスかパスワードが違います" }, 401);
	let [found] = await db(c.env).select({ id: user.id }).from(user).where(eq(user.email, want)).limit(1);
	if (!found) {
		const now = new Date();
		[found] = await db(c.env)
			.insert(user)
			.values({ id: crypto.randomUUID(), name: REVIEW_NAME, email: want, emailVerified: true, createdAt: now, updatedAt: now })
			.returning({ id: user.id });
	}
	const ctx = await createAuth(c.env).$context;
	const session = await ctx.internalAdapter.createSession(found.id);
	if (!session?.token) return c.json({ error: "ログインできませんでした" }, 500);
	return c.json({ token: session.token });
});

const BODY_MAX = 200;
const RANGE_MAX = 60;
const FEED_SIZE = 30;
const SONGS_SIZE = 50;
const SONG_MOMENTS_MAX = 500;
// ランキングは100位まで。一度に返すのは limit 件（既定30、最大50）で、続きは offset を付けて読む
const RANKING_SIZE = 30;
const RANKING_MAX = 100;
const RANKING_PAGE_MAX = 50;
const SONG_ID = /^\d{1,20}$/;
const MOMENT_ID = /^\d{1,12}$/;
const ANON = "名無し";
const AUTO_HIDE_REPORTS = 3;
const INDEX_SCAN = 2000;
const REPORT_REASONS = ["関係ない内容", "悪口・嫌がらせ", "歌詞の書き写し", "宣伝・スパム", "その他"] as const;
const visible = and(eq(moments.hidden, false), eq(moments.deleting, false));
const VARIANT = /live|first take|instrumental|inst\.|off vocal|remix|karaoke|acoustic|ver\.|version|ライブ|カラオケ/i;

const db = (env: Env) => drizzle(env.DB);

const publicMoment = {
	id: moments.id,
	songId: moments.songId,
	seconds: moments.seconds,
	endSeconds: moments.endSeconds,
	youtubeId: moments.youtubeId,
	kind: moments.kind,
	body: moments.body,
	likes: moments.likes,
	authorKey: moments.authorKey,
	createdAt: moments.createdAt,
};

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;
const CONTACT_MAX = 1000;
const REPLY_MAX = 100;

const clientKey = (header: (name: string) => string | undefined) => lineOf(header("CF-Connecting-IP") ?? "local");

const authorKeyOf = async (deviceId: string) => {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cool-author:${deviceId}`));
	return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const ipKeyOf = (header: (name: string) => string | undefined) => authorKeyOf(`ip:${clientKey(header)}`);

const sameText = (a: string, b: string) => {
	const enc = new TextEncoder();
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
};

const TOO_MANY = { error: "操作が多すぎます。少し待ってからもう一度どうぞ" };

const sameOrigin = (origin: string | undefined, url: string) => {
	if (!origin) return true;
	try {
		return new URL(origin).host === new URL(url).host;
	} catch {
		return false;
	}
};

app.use("/api/*", async (c, next) => {
	if (c.req.method === "GET" || c.req.method === "HEAD") return next();
	if (!c.req.path.startsWith("/api/auth/") && !sameOrigin(c.req.header("Origin"), c.req.url)) {
		return c.json({ error: "このサイトからの操作ではありません" }, 403);
	}
	// 使われ方の記録は書き込みの回数に数えず、別の枠で数える（記録のせいで投稿やリアクションが断られず、同じ回線に大勢いても記録が落ちにくいように）
	const limiter = c.req.path === "/api/events" ? c.env.EVENT_LIMIT : c.env.WRITE_LIMIT;
	const { success } = await limiter.limit({ key: clientKey((n) => c.req.header(n)) });
	if (!success) return c.json(TOO_MANY, 429);
	return next();
});

const isKind = (v: unknown): v is MomentKind => typeof v === "string" && (MOMENT_KINDS as readonly string[]).includes(v);

const findSong = async (env: Env, id: string) => {
	const [found] = await db(env).select().from(songs).where(eq(songs.id, id)).limit(1);
	return found ?? null;
};

type Defer = (task: Promise<unknown>) => void;

// ブラウザから受け取った曲を Apple で確かめ直す。見つからなければ（切り抜きがない限り）消し、見つかれば上書きする
const verifySong = async (env: Env, id: string) => {
	const checked = await lookupSong(id).catch(() => undefined);
	if (checked === undefined) return undefined;
	if (checked === null) {
		const unused = and(eq(songs.id, id), eq(songs.verified, false), sql`not exists (select 1 from moments where moments.song_id = ${id})`);
		// 確かめている間に動画が付くことがある。残っていると曲を消せない
		await db(env).batch([
			db(env)
				.delete(songVideos)
				.where(inArray(songVideos.songId, db(env).select({ id: songs.id }).from(songs).where(unused))),
			db(env).delete(songs).where(unused),
		]);
		return null;
	}
	await db(env)
		.update(songs)
		.set({ ...checked, verified: true })
		.where(eq(songs.id, id));
	return findSong(env, id);
};

// found に読んだ行を渡すと読み直さない。defer を渡すと、未確認の曲は確かめを待たずに返し、確かめは裏で続ける
// （Cloudflare からの Apple への問い合わせは断られることが多く、待つと曲を開くたびに数百ミリ秒かかるため）
const ensureSong = async (env: Env, id: string, opts: { found?: typeof songs.$inferSelect | null; defer?: Defer } = {}) => {
	const found = opts.found !== undefined ? opts.found : await findSong(env, id);
	if (found?.verified) return found;
	if (found) {
		if (opts.defer) {
			opts.defer(verifySong(env, id).catch(() => undefined));
			return found;
		}
		const checked = await verifySong(env, id);
		return checked === undefined ? found : checked;
	}
	const song = await lookupSong(id);
	if (!song) return null;
	await db(env).insert(songs).values(song).onConflictDoNothing();
	return findSong(env, id);
};

const loadSong = async (env: Env, id: string, opts: { found?: typeof songs.$inferSelect | null; defer?: Defer } = {}) => {
	if (!SONG_ID.test(id)) return { error: "曲が見つかりません", status: 404 as const };
	try {
		const song = await ensureSong(env, id, opts);
		return song ? { song } : { error: "曲が見つかりません", status: 404 as const };
	} catch {
		return { error: "曲の情報を取れませんでした", status: 502 as const };
	}
};

const VERSION_SUFFIX = /\s*[(（[［【][^)）\]］】]*[)）\]］】]\s*$/;

const titleKey = (title: string) => (title.replace(VERSION_SUFFIX, "").trim() || title).normalize("NFKC").toLowerCase().replace(/\s+/g, "");

const VERSIONS_MAX = 90;

const versionsOf = async (env: Env, song: typeof songs.$inferSelect) => {
	const rows = await db(env).select({ id: songs.id, title: songs.title, createdAt: songs.createdAt }).from(songs).where(eq(songs.artistId, song.artistId));
	const key = titleKey(song.title);
	const same = rows.filter((r) => r.id === song.id || titleKey(r.title) === key);
	if (same.length < 2) return { ids: [song.id], mainId: song.id };
	// 値は、曲の番号のほかに visible の2個が付く
	const used = await Promise.all(
		chunksForD1(
			same.map((r) => r.id),
			1,
			2,
		).map((part) =>
			db(env)
				.selectDistinct({ id: moments.songId })
				.from(moments)
				.where(and(inArray(moments.songId, part), visible)),
		),
	);
	const usedIds = new Set(used.flat().map((u) => u.id));
	const main = same.filter((r) => usedIds.has(r.id)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))[0];
	const mainId = main?.id ?? song.id;
	// この番号はほかの条件と一緒に1回で渡すので、まとめる版は90個まで（開いた曲とまとめ先は必ず入れる）
	return { ids: [...new Set([song.id, mainId, ...same.map((r) => r.id)])].slice(0, VERSIONS_MAX), mainId };
};

const VIDEO_RETRY_MS = 7 * 24 * 60 * 60 * 1000;
// 動画の選び方を変えた時刻。これより前に探して公式が見つからなかった曲は、次に開かれたときに一度だけ探し直す
const VIDEO_RULES_SINCE = Date.parse("2026-12-27T10:56:00Z");

const videoFields = {
	youtubeId: songVideos.youtubeId,
	title: songVideos.title,
	channel: songVideos.channel,
	seconds: songVideos.seconds,
	views: songVideos.views,
	kind: songVideos.kind,
};

const listVideos = async (env: Env, song: { id: string; title: string; artistName: string; youtubeId: string | null }) =>
	(await db(env).select(videoFields).from(songVideos).where(eq(songVideos.songId, song.id)))
		.filter((v) => v.youtubeId === song.youtubeId || usableVideo(v.title, v.channel, song))
		.map((v) => ({ ...v, kind: classifyVideo(v.title, v.channel, song) }));

const saveVideos = async (env: Env, songId: string, list: VideoCandidate[]) => {
	// 有名な曲は20本近く見つかる。1本に値を7個使う
	const [head, ...rest] = chunksForD1(list, 7).map((part) =>
		db(env)
			.insert(songVideos)
			.values(part.map((v) => ({ songId, ...v })))
			// 題名は入れ直さないので、取り直した時刻（refreshedAt）もここでは進めない
			.onConflictDoUpdate({ target: [songVideos.songId, songVideos.youtubeId], set: { views: sql`excluded.views`, seconds: sql`excluded.seconds` } }),
	);
	if (head) await db(env).batch([head, ...rest]);
};

const ensureVideos = async (env: Bindings, song: typeof songs.$inferSelect, listed?: Awaited<ReturnType<typeof listVideos>>) => {
	let videos = listed ?? (await listVideos(env, song));
	const fresh = song.videoCheckedAt && Date.now() - song.videoCheckedAt.getTime() < VIDEO_RETRY_MS;
	const outdated = !videos.some((v) => v.kind === "official") && (song.videoCheckedAt?.getTime() ?? 0) < VIDEO_RULES_SINCE;
	if (((videos.length === 0 && !fresh) || outdated) && env.YOUTUBE_API_KEY) {
		const found = await searchVideos(env.YOUTUBE_API_KEY, song).catch(() => null);
		if (found) {
			await saveVideos(env, song.id, found);
			await db(env).update(songs).set({ videoCheckedAt: new Date() }).where(eq(songs.id, song.id));
			videos = await listVideos(env, song);
			// 最初に出る動画がカバーなどで、公式が見つかったら公式に替える（投稿済みの切り抜きは、自分の動画を持っているので変わらない）
			const main = videos.find((v) => v.youtubeId === song.youtubeId);
			const official = videos.find((v) => v.kind === "official");
			if (official && (main?.kind === "cover" || main?.kind === "other")) {
				await db(env).update(songs).set({ youtubeId: official.youtubeId }).where(eq(songs.id, song.id));
				song = { ...song, youtubeId: official.youtubeId };
			}
		}
	}
	if (song.youtubeId && !videos.some((v) => v.youtubeId === song.youtubeId)) {
		const info = await fetchVideoInfo(song.youtubeId).catch(() => null);
		const legacy: VideoCandidate = {
			youtubeId: song.youtubeId,
			title: info?.title ?? song.title,
			channel: info?.channel ?? "",
			seconds: null,
			views: null,
			kind: info ? classifyVideo(info.title, info.channel, song) : "other",
		};
		await saveVideos(env, song.id, [legacy]);
		videos = [...videos, legacy];
	}
	if (!song.youtubeId && videos.length > 0) {
		const first = videos.find((v) => v.kind === "official") ?? videos[0];
		await db(env)
			.update(songs)
			.set({ youtubeId: first.youtubeId })
			.where(and(eq(songs.id, song.id), sql`${songs.youtubeId} is null`));
		song = { ...song, youtubeId: first.youtubeId };
	}
	return { song, videos };
};

const isHost = (v: unknown, ok: (host: string) => boolean) => {
	if (typeof v !== "string" || v.length > 500) return false;
	try {
		const u = new URL(v);
		return u.protocol === "https:" && ok(u.hostname);
	} catch {
		return false;
	}
};

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim().length > 0 && v.length <= max ? v : null);

app.post("/api/songs", async (c) => {
	const input = await c.req.json<{ song?: Record<string, unknown> }>().catch(() => null);
	const s = input?.song;
	const id = typeof s?.id === "string" && SONG_ID.test(s.id) ? s.id : null;
	const title = text(s?.title, 200);
	const artistName = text(s?.artistName, 200);
	const artistId = typeof s?.artistId === "string" && /^\d{1,15}$/.test(s.artistId) ? s.artistId : null;
	if (!s || !id || !title || !artistName || !artistId) return c.json({ error: "曲の情報が正しくありません" }, 400);
	const albumName = s.albumName == null ? null : text(s.albumName, 200);
	const artworkUrl = s.artworkUrl == null ? null : isHost(s.artworkUrl, (h) => h.endsWith(".mzstatic.com")) ? (s.artworkUrl as string) : undefined;
	const storeUrl =
		s.storeUrl == null ? null : isHost(s.storeUrl, (h) => h === "music.apple.com" || h === "itunes.apple.com") ? (s.storeUrl as string) : undefined;
	const durationMs =
		s.durationMs == null
			? null
			: Number.isInteger(s.durationMs) && (s.durationMs as number) > 0 && (s.durationMs as number) < 3_600_000
				? (s.durationMs as number)
				: undefined;
	if (artworkUrl === undefined || storeUrl === undefined || durationMs === undefined) return c.json({ error: "曲の情報が正しくありません" }, 400);
	if (await findSong(c.env, id)) return c.json({ ok: true });
	// 未確認として先に入れ、Apple での確かめは裏で行う（見つからない曲なら、確かめたときに消える）
	await db(c.env).insert(songs).values({ id, title, artistId, artistName, albumName, artworkUrl, storeUrl, durationMs, verified: false }).onConflictDoNothing();
	c.executionCtx.waitUntil(verifySong(c.env, id).catch(() => undefined));
	return c.json({ ok: true });
});

app.get("/api/search", async (c) => {
	const q = c.req.query("q")?.trim() ?? "";
	if (q.length === 0) return c.json({ songs: [] });
	if (q.length > 100) return c.json({ error: "検索語が長すぎます" }, 400);
	try {
		return c.json({ songs: await searchSongs(q) });
	} catch (e) {
		console.error("search failed", e instanceof Error ? e.message : e);
		return c.json({ error: "曲の検索に失敗しました" }, 502);
	}
});

app.post("/api/resolve", async (c) => {
	const input = await c.req.json<{ url?: unknown }>().catch(() => null);
	const link = typeof input?.url === "string" ? parseYoutubeLink(input.url) : null;
	if (!link) return c.json({ error: "YouTube の動画のリンクではないようです" }, 400);
	const video = await fetchVideoInfo(link.id).catch(() => null);
	if (!video) return c.json({ error: "この動画の情報を取れませんでした（埋め込みできない動画かもしれません）" }, 404);

	const listed = listedSongs(video);
	// listed を知らない版のアプリは query だけで探すので、1曲目の検索語を渡す
	const query = listed[0]?.query ?? songQueryFromVideo(video);
	const found = listed.length ? [] : await searchSongs(query).catch(() => []);
	const variant = (t: string) => VARIANT.test(t) && !VARIANT.test(video.title);
	const top = [...found].sort((a, b) => Number(variant(a.title)) - Number(variant(b.title))).slice(0, 8);
	const known = top.length
		? await db(c.env)
				.select({ id: songs.id, youtubeId: songs.youtubeId })
				.from(songs)
				.where(
					inArray(
						songs.id,
						top.map((s) => s.id),
					),
				)
		: [];
	const videoOf = new Map(known.map((k) => [k.id, k.youtubeId]));
	return c.json({
		youtubeId: link.id,
		start: link.start,
		video,
		query,
		listed,
		candidates: top.map((s) => ({ ...s, youtubeId: videoOf.get(s.id) ?? null })),
	});
});

// 新しい順に FEED_SIZE 件ずつ返す。続きは、返した next を before に付けて読む（最後まで読んだら next は null）。
// 件数で飛ばすと、読んでいる間に投稿があったときに同じものがまた出るので、最後の1件の「時刻_番号」より古いものを返す
const FEED_CURSOR = /^(\d{1,12})_(\d{1,12})$/;
app.get("/api/moments", async (c) => {
	const before = c.req.query("before");
	const cursor = before?.match(FEED_CURSOR);
	if (before !== undefined && !cursor) return c.json({ error: "続きの位置が正しくありません" }, 400);
	const older = cursor ? sql`(${moments.createdAt}, ${moments.id}) < (${Number(cursor[1])}, ${Number(cursor[2])})` : undefined;
	const rows = await db(c.env)
		.select({ moment: publicMoment, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(visible, older))
		.orderBy(desc(moments.createdAt), desc(moments.id))
		.limit(FEED_SIZE + 1);
	const page = rows.slice(0, FEED_SIZE);
	const last = page.at(-1)?.moment;
	const list = await withReactions(
		c.env,
		page.map(({ moment, song }) => ({ ...moment, song })),
	);
	return c.json({
		moments: list,
		next: last && rows.length > FEED_SIZE ? `${Math.floor(last.createdAt.getTime() / 1000)}_${last.id}` : null,
	});
});

// 処理の段ごとの時間を Server-Timing で返す（本番で、どこに時間がかかっているかを測れるように）
const stopwatch = () => {
	const start = Date.now();
	let last = start;
	const laps: string[] = [];
	return {
		// 前の区切りからの時間
		lap: (name: string) => {
			const now = Date.now();
			laps.push(`${name};dur=${now - last}`);
			last = now;
		},
		// 並べて投げたものの、それぞれの時間（区切りは動かさない）
		since: (name: string, from: number) => laps.push(`${name};dur=${Date.now() - from}`),
		header: () => [...laps, `total;dur=${Date.now() - start}`].join(", "),
	};
};

app.get("/api/songs/:id", async (c) => {
	const watch = stopwatch();
	const id = c.req.param("id");
	const known = SONG_ID.test(id) ? await findSong(c.env, id) : null;
	if (!known?.verified || !known.youtubeId) {
		const { success } = await c.env.WRITE_LIMIT.limit({ key: `lookup:${clientKey((n) => c.req.header(n))}` });
		if (!success) return c.json(TOO_MANY, 429);
	}
	const loaded = await loadSong(c.env, id, { found: known, defer: (task) => c.executionCtx.waitUntil(task) });
	watch.lap("song");
	if ("error" in loaded) return c.json({ error: loaded.error }, loaded.status, { "Server-Timing": watch.header() });
	// 互いを待たない問い合わせは並べて投げる
	const [versions, listed, u] = await Promise.all([versionsOf(c.env, loaded.song), listVideos(c.env, loaded.song), currentUser(c.env, c.req.raw.headers)]);
	watch.lap("versions_user");
	const fanout = Date.now();
	if (versions.mainId !== loaded.song.id) return c.json({ redirect: versions.mainId }, 200, { "Server-Timing": watch.header() });
	const [{ song, videos }, list, ownIds] = await Promise.all([
		ensureVideos(c.env, loaded.song, listed).finally(() => watch.since("videos", fanout)),
		db(c.env)
			.select(publicMoment)
			.from(moments)
			.where(and(inArray(moments.songId, versions.ids), visible))
			.orderBy(desc(moments.createdAt), desc(moments.id))
			.limit(SONG_MOMENTS_MAX)
			.then((rows) => withReactions(c.env, rows))
			.finally(() => watch.since("moments", fanout)),
		u
			? db(c.env)
					.select({ id: moments.id })
					.from(moments)
					.where(and(inArray(moments.songId, versions.ids), eq(moments.userId, u.id)))
					.then((rows) => rows.map((r) => r.id))
			: Promise.resolve([]),
	]);
	return c.json({ song, videos, moments: list, ownIds }, 200, { "Server-Timing": watch.header() });
});

app.put("/api/songs/:id/youtube", async (c) => {
	const loaded = await loadSong(c.env, c.req.param("id"));
	if ("error" in loaded) return c.json({ error: loaded.error }, loaded.status);
	const input = await c.req.json<{ url?: unknown }>().catch(() => null);
	const link = typeof input?.url === "string" ? parseYoutubeLink(input.url) : null;
	if (!link) return c.json({ error: "YouTube の動画のリンクを貼ってください" }, 400);

	const { song } = loaded;
	const [have] = await db(c.env)
		.select(videoFields)
		.from(songVideos)
		.where(and(eq(songVideos.songId, song.id), eq(songVideos.youtubeId, link.id)))
		.limit(1);
	if (have) return c.json({ youtubeId: link.id, video: have });
	const info = await fetchVideoInfo(link.id).catch(() => null);
	if (!info) return c.json({ error: "この動画は埋め込めないようです" }, 400);
	const detail = c.env.YOUTUBE_API_KEY ? (await fetchVideoDetails(c.env.YOUTUBE_API_KEY, [link.id]).catch(() => null))?.get(link.id) : undefined;
	const problem = checkPastedVideo(info, song, detail?.seconds ?? null);
	if (problem) return c.json({ error: problem }, 400);
	const video: VideoCandidate = {
		youtubeId: link.id,
		title: info.title,
		channel: info.channel,
		seconds: detail?.seconds ?? null,
		views: detail?.views ?? null,
		kind: classifyVideo(info.title, info.channel, song),
	};
	await saveVideos(c.env, song.id, [video]);
	if (!song.youtubeId) await db(c.env).update(songs).set({ youtubeId: link.id }).where(eq(songs.id, song.id));
	return c.json({ youtubeId: link.id, video });
});

app.post("/api/songs/:id/moments", async (c) => {
	const loaded = await loadSong(c.env, c.req.param("id"));
	if ("error" in loaded) return c.json({ error: loaded.error }, loaded.status);
	const { song } = loaded;

	const { success } = await c.env.POST_LIMIT.limit({ key: clientKey((n) => c.req.header(n)) });
	if (!success) return c.json(TOO_MANY, 429);

	const input = await c.req
		.json<{ seconds?: unknown; endSeconds?: unknown; kind?: unknown; body?: unknown; deviceId?: unknown; youtubeId?: unknown }>()
		.catch(() => null);
	const youtubeId = typeof input?.youtubeId === "string" ? input.youtubeId : song.youtubeId;
	if (!youtubeId) return c.json({ error: "動画を選んでください" }, 400);
	const videoOf = async (ids: string[]) =>
		(
			await db(c.env)
				.select(videoFields)
				.from(songVideos)
				.where(and(inArray(songVideos.songId, ids), eq(songVideos.youtubeId, youtubeId)))
				.limit(1)
		)[0];
	let chosen = await videoOf([song.id]);
	if (!chosen && youtubeId !== song.youtubeId) {
		// 同じ曲の別の版（ライブ版など）で開いて貼った動画は、その版に付いている。まとめ先の曲にも付けて使えるようにする
		const { ids } = await versionsOf(c.env, song);
		chosen = await videoOf(ids);
		if (chosen) await saveVideos(c.env, song.id, [chosen]);
	}
	if (!chosen && youtubeId !== song.youtubeId) return c.json({ error: "この曲の動画ではありません" }, 400);
	const authorKey = typeof input?.deviceId === "string" && DEVICE_ID.test(input.deviceId) ? await authorKeyOf(input.deviceId) : null;
	const seconds = typeof input?.seconds === "number" ? Math.floor(input.seconds) : NaN;
	const endSeconds = typeof input?.endSeconds === "number" ? Math.ceil(input.endSeconds) : NaN;
	const maxSeconds = chosen?.seconds ?? (song.durationMs ? Math.ceil(song.durationMs / 1000) : 60 * 60);
	const body = typeof input?.body === "string" ? input.body.trim() : "";

	if (!Number.isFinite(seconds) || !Number.isFinite(endSeconds) || seconds < 0 || endSeconds > maxSeconds) {
		return c.json({ error: "時間が曲の長さの外です" }, 400);
	}
	if (endSeconds <= seconds || endSeconds - seconds > RANGE_MAX) {
		return c.json({ error: `区間は1〜${RANGE_MAX}秒にしてください` }, 400);
	}
	if (!isKind(input?.kind)) return c.json({ error: "種類を選んでください" }, 400);
	if (body.length > BODY_MAX) return c.json({ error: `一言は${BODY_MAX}文字までです` }, 400);

	const u = await currentUser(c.env, c.req.raw.headers);
	if (u && (await deletionPending(c.env, u.id))) {
		return c.json({ error: "アカウントの削除の手続き中です。設定の「削除を取り消す」を押すと、また投稿できます" }, 409);
	}

	const editToken = crypto.randomUUID();
	const [moment] = await db(c.env)
		.insert(moments)
		.values({
			songId: song.id,
			seconds,
			endSeconds,
			youtubeId,
			kind: input.kind,
			body,
			authorName: ANON,
			editToken,
			authorKey,
			userId: u?.id ?? null,
		})
		.returning(publicMoment);
	// 送ったリンクが開かれる前に、共有カードを描いておくよう cool-cards に頼む。頼めなくても、カードを開かれたときに描く
	c.executionCtx.waitUntil(c.env.CARD_QUEUE.send({ momentId: moment.id } satisfies CardJob).catch((e) => console.error("card queue", moment.id, e)));
	return c.json({ moment, editToken }, 201);
});

app.delete("/api/moments/:id", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const input = await c.req.json<{ token?: unknown }>().catch(() => null);
	const u = await currentUser(c.env, c.req.raw.headers);
	const owner = typeof input?.token === "string" ? eq(moments.editToken, input.token) : u ? eq(moments.userId, u.id) : null;
	if (!owner) return c.json({ error: "この切り抜きは消せません" }, 403);
	const [target] = await db(c.env)
		.select({ id: moments.id })
		.from(moments)
		.where(and(eq(moments.id, Number(id)), owner))
		.limit(1);
	if (!target) return c.json({ error: "この切り抜きは消せません" }, 403);
	await db(c.env).batch([
		db(c.env).delete(likes).where(eq(likes.momentId, target.id)),
		db(c.env).delete(reports).where(eq(reports.momentId, target.id)),
		// 残すと、押しても開けないお知らせになり、まだ送っていない分は通知でも届く
		db(c.env).delete(notices).where(eq(notices.momentId, target.id)),
		db(c.env).delete(moments).where(eq(moments.id, target.id)),
	]);
	return c.json({ ok: true });
});

app.patch("/api/moments/:id", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const input = await c.req.json<{ token?: unknown; body?: unknown }>().catch(() => null);
	const body = typeof input?.body === "string" ? input.body.trim() : "";
	if (typeof input?.token !== "string") return c.json({ error: "この印は直せません" }, 403);
	if (body.length > BODY_MAX) return c.json({ error: `一言は${BODY_MAX}文字までです` }, 400);
	const [moment] = await db(c.env)
		.update(moments)
		.set({ body })
		.where(and(eq(moments.id, Number(id)), eq(moments.editToken, input.token)))
		.returning(publicMoment);
	if (!moment) return c.json({ error: "この印は直せません" }, 403);
	return c.json({ moment });
});

const JST = 9 * 60 * 60 * 1000;

type Period = "week" | "month" | "all";

const periodStart = (period: Period): Date | null => {
	if (period === "all") return null;
	const jst = new Date(Date.now() + JST);
	const y = jst.getUTCFullYear();
	const m = jst.getUTCMonth();
	const d = jst.getUTCDate();
	const startJst = period === "month" ? Date.UTC(y, m, 1) : Date.UTC(y, m, d - ((jst.getUTCDay() + 6) % 7));
	return new Date(startJst - JST);
};

const isReaction = (v: unknown): v is Reaction => typeof v === "string" && (REACTIONS as readonly string[]).includes(v);

type Counts = Record<Reaction, number>;
const emptyCounts = (): Counts => ({ cool: 0, shimiru: 0, agaru: 0, toriha: 0 });

const countsFor = async (env: Env, ids: number[]) => {
	const map = new Map<number, Counts>();
	const parts = await Promise.all(
		chunksForD1(ids, 1).map((part) =>
			db(env)
				.select({ momentId: likes.momentId, kind: likes.kind, n: count() })
				.from(likes)
				.where(inArray(likes.momentId, part))
				.groupBy(likes.momentId, likes.kind),
		),
	);
	for (const r of parts.flat()) {
		const c = map.get(r.momentId) ?? emptyCounts();
		c[r.kind] = r.n;
		map.set(r.momentId, c);
	}
	return map;
};

const withReactions = async <T extends { id: number }>(env: Env, list: T[]) => {
	const map = await countsFor(
		env,
		list.map((m) => m.id),
	);
	return list.map((m) => ({ ...m, reactions: map.get(m.id) ?? emptyCounts() }));
};

const readReaction = async (c: { req: { param: (k: string) => string; json: <T>() => Promise<T> } }) => {
	const id = c.req.param("id");
	const input = await c.req.json<{ deviceId?: unknown; kind?: unknown }>().catch(() => null);
	const deviceId = typeof input?.deviceId === "string" ? input.deviceId : "";
	if (!MOMENT_ID.test(id) || !DEVICE_ID.test(deviceId) || !isReaction(input?.kind)) return null;
	return { momentId: Number(id), deviceId, kind: input.kind };
};

const actorKey = async (c: { env: Bindings; req: { raw: Request } }, deviceId: string) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	return u ? `user:${u.id}` : deviceId;
};

app.post("/api/moments/:id/reactions", async (c) => {
	const r0 = await readReaction(c);
	if (!r0) return c.json({ error: "反応できませんでした" }, 400);
	const r = { ...r0, deviceId: await actorKey(c, r0.deviceId) };
	const [target] = await db(c.env)
		.select({ id: moments.id })
		.from(moments)
		.where(and(eq(moments.id, r.momentId), visible))
		.limit(1);
	if (!target) return c.json({ error: "見つかりません" }, 404);
	const anonymous = !r.deviceId.startsWith("user:");
	const ipKey = anonymous ? await ipKeyOf((n) => c.req.header(n)) : null;
	if (ipKey) {
		const [taken] = await db(c.env)
			.select({ id: likes.id })
			.from(likes)
			.where(and(eq(likes.momentId, r.momentId), eq(likes.kind, r.kind), eq(likes.ipKey, ipKey), sql`${likes.deviceId} <> ${r.deviceId}`))
			.limit(1);
		if (taken) return c.json({ error: "この回線からはもう反応しています" }, 409);
	}
	const inserted = await db(c.env)
		.insert(likes)
		.values({ ...r, ipKey })
		.onConflictDoNothing()
		.returning({ id: likes.id });
	if (inserted.length > 0) {
		await db(c.env)
			.update(moments)
			.set({ likes: sql`${moments.likes} + 1` })
			.where(eq(moments.id, r.momentId));
		// 切り抜きを作った人へのお知らせは、返事を待たせずに裏で書く
		c.executionCtx.waitUntil(noteReaction(c.env, r.momentId, r.kind, r.deviceId, { authorKeyOf }).catch((e) => console.error("reaction notice", e)));
	}
	const map = await countsFor(c.env, [r.momentId]);
	return c.json({ reactions: map.get(r.momentId) ?? emptyCounts() });
});

app.delete("/api/moments/:id/reactions", async (c) => {
	const r0 = await readReaction(c);
	if (!r0) return c.json({ error: "取り消せませんでした" }, 400);
	const r = { ...r0, deviceId: await actorKey(c, r0.deviceId) };
	const removed = await db(c.env)
		.delete(likes)
		.where(and(eq(likes.momentId, r.momentId), eq(likes.deviceId, r.deviceId), eq(likes.kind, r.kind)))
		.returning({ id: likes.id });
	if (removed.length > 0) {
		await db(c.env)
			.update(moments)
			.set({ likes: sql`max(${moments.likes} - 1, 0)` })
			.where(eq(moments.id, r.momentId));
	}
	const map = await countsFor(c.env, [r.momentId]);
	return c.json({ reactions: map.get(r.momentId) ?? emptyCounts() });
});

app.get("/api/moments/:id", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const [row] = await db(c.env)
		.select({ moment: publicMoment, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(eq(moments.id, Number(id)), visible))
		.limit(1);
	if (!row) return c.json({ error: "この切り抜きは見つかりません" }, 404);
	const [moment] = await withReactions(c.env, [row.moment]);
	return c.json({ moment, song: row.song });
});

app.post("/api/me/claim", async (c) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	if (!u) return c.json({ error: "ログインしてください" }, 401);
	const input = await c.req.json<{ deviceId?: unknown }>().catch(() => null);
	const deviceId = typeof input?.deviceId === "string" ? input.deviceId : "";
	if (!DEVICE_ID.test(deviceId)) return c.json({ error: "端末が分かりません" }, 400);
	const userKey = `user:${u.id}`;
	await c.env.DB.batch([
		c.env.DB.prepare(
			// 同じ切り抜きに2種類以上が重なっていることもあるので、消す件数だけ引く
			`UPDATE moments SET agrees = max(agrees - (
				SELECT count(*) FROM likes d WHERE d.moment_id = moments.id AND d.device_id = ?1
				AND EXISTS (SELECT 1 FROM likes x WHERE x.device_id = ?2 AND x.moment_id = d.moment_id AND x.kind = d.kind)
			), 0) WHERE id IN (SELECT moment_id FROM likes WHERE device_id = ?1)`,
		).bind(deviceId, userKey),
		c.env.DB.prepare(
			"DELETE FROM likes WHERE device_id = ?1 AND EXISTS (SELECT 1 FROM likes x WHERE x.device_id = ?2 AND x.moment_id = likes.moment_id AND x.kind = likes.kind)",
		).bind(deviceId, userKey),
		c.env.DB.prepare("UPDATE likes SET device_id = ?2 WHERE device_id = ?1").bind(deviceId, userKey),
		c.env.DB.prepare("UPDATE moments SET user_id = ?1 WHERE author_key = ?2 AND user_id IS NULL").bind(u.id, await authorKeyOf(deviceId)),
		// 削除の手続き中にログインし直しただけでは、引き継いだ切り抜きを表に出さない（取り消したら、まとめて戻る）
		c.env.DB.prepare("UPDATE moments SET deleting = 1 WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM pending_deletions WHERE user_id = ?1)").bind(u.id),
	]);
	return c.json({ ok: true });
});

const DELETE_REASON_LABEL: Record<(typeof DELETE_REASONS)[number], string> = {
	unused: "使わなくなった",
	confusing: "使い方が分かりにくい",
	missing: "欲しい機能がない",
	bugs: "不具合が多い",
	privacy: "プライバシーが気になる",
	other_service: "ほかのサービスを使う",
	recreate: "アカウントを作り直したい",
	other: "その他",
};

const DELETE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

// アカウントの削除を申し込んで、まだ取り消していないか
const deletionPending = async (env: Env, userId: string) =>
	(await env.DB.prepare("SELECT 1 FROM pending_deletions WHERE user_id = ?1").bind(userId).first()) !== null;

const purgeUser = (env: Env, userId: string) => {
	const userKey = `user:${userId}`;
	return env.DB.batch([
		env.DB.prepare("DELETE FROM likes WHERE moment_id IN (SELECT id FROM moments WHERE user_id = ?1)").bind(userId),
		env.DB.prepare("DELETE FROM reports WHERE moment_id IN (SELECT id FROM moments WHERE user_id = ?1)").bind(userId),
		env.DB.prepare("DELETE FROM notices WHERE moment_id IN (SELECT id FROM moments WHERE user_id = ?1)").bind(userId),
		env.DB.prepare("DELETE FROM moments WHERE user_id = ?1").bind(userId),
		env.DB.prepare(
			"UPDATE moments SET agrees = max(agrees - (SELECT count(*) FROM likes l WHERE l.moment_id = moments.id AND l.device_id = ?1), 0) WHERE id IN (SELECT moment_id FROM likes WHERE device_id = ?1)",
		).bind(userKey),
		env.DB.prepare("DELETE FROM likes WHERE device_id = ?1").bind(userKey),
		env.DB.prepare("DELETE FROM reports WHERE reporter_key = ?1").bind(userKey),
		env.DB.prepare("DELETE FROM session WHERE user_id = ?1").bind(userId),
		env.DB.prepare("DELETE FROM account WHERE user_id = ?1").bind(userId),
		env.DB.prepare("DELETE FROM user WHERE id = ?1").bind(userId),
		env.DB.prepare("DELETE FROM pending_deletions WHERE user_id = ?1").bind(userId),
		env.DB.prepare("DELETE FROM notice_reads WHERE reader_key = ?1").bind(userKey),
		env.DB.prepare("DELETE FROM notices WHERE recipient = ?1").bind(userKey),
		env.DB.prepare("DELETE FROM shelf_items WHERE shelf_id IN (SELECT id FROM shelves WHERE owner_key = ?1)").bind(userKey),
		env.DB.prepare("DELETE FROM shelves WHERE owner_key = ?1").bind(userKey),
		env.DB.prepare("DELETE FROM push_devices WHERE user_id = ?1").bind(userId),
	]);
};

app.post("/api/me/delete", async (c) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	if (!u) return c.json({ error: "ログインしてください" }, 401);
	const input = await c.req.json<{ confirm?: unknown; reasons?: unknown; note?: unknown }>().catch(() => null);
	if (input?.confirm !== true) return c.json({ error: "確認のチェックを入れてください" }, 400);
	const reasons = Array.isArray(input.reasons)
		? [...new Set(input.reasons.filter((r): r is (typeof DELETE_REASONS)[number] => (DELETE_REASONS as readonly unknown[]).includes(r)))]
		: [];
	const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : "";
	const purgeAt = new Date(Date.now() + DELETE_GRACE_MS);
	await c.env.DB.batch([
		c.env.DB.prepare("INSERT OR REPLACE INTO pending_deletions (user_id, purge_at) VALUES (?1, ?2)").bind(u.id, Math.floor(purgeAt.getTime() / 1000)),
		c.env.DB.prepare("UPDATE moments SET deleting = 1 WHERE user_id = ?1").bind(u.id),
		c.env.DB.prepare("DELETE FROM session WHERE user_id = ?1").bind(u.id),
		c.env.DB.prepare("INSERT INTO account_deletions (reasons, note) VALUES (?1, ?2)").bind(reasons.join(","), note),
	]);
	await notifySlack(
		c,
		`*モルソのアカウントの削除の申し込み*（3日後に削除）${reasons.length ? `\n理由: ${reasons.map((r) => DELETE_REASON_LABEL[r]).join("、")}` : ""}${note ? `\nその他: ${slackText(note)}` : ""}`,
	);
	return c.json({ ok: true, purgeAt });
});

app.post("/api/me/delete/cancel", async (c) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	if (!u) return c.json({ error: "ログインしてください" }, 401);
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM pending_deletions WHERE user_id = ?1").bind(u.id),
		c.env.DB.prepare("UPDATE moments SET deleting = 0 WHERE user_id = ?1").bind(u.id),
	]);
	await notifySlack(c, "*モルソのアカウントの削除が取り消されました*");
	return c.json({ ok: true });
});

app.get("/api/me", async (c) => {
	const deviceId = c.req.query("deviceId") ?? "";
	if (!DEVICE_ID.test(deviceId)) return c.json({ error: "端末が分かりません" }, 400);
	const u = await currentUser(c.env, c.req.raw.headers);
	const keys = u ? [deviceId, `user:${u.id}`] : [deviceId];
	const myKey = await authorKeyOf(deviceId);
	const [reactedRows, mineRows] = await Promise.all([
		db(c.env)
			.select({ moment: publicMoment, song: songs, kind: likes.kind, at: likes.createdAt })
			.from(likes)
			.innerJoin(moments, eq(likes.momentId, moments.id))
			.innerJoin(songs, eq(moments.songId, songs.id))
			.where(and(inArray(likes.deviceId, keys), visible))
			.orderBy(desc(likes.createdAt))
			.limit(600),
		db(c.env)
			.select({ moment: publicMoment, song: songs })
			.from(moments)
			.innerJoin(songs, eq(moments.songId, songs.id))
			.where(and(u ? or(eq(moments.authorKey, myKey), eq(moments.userId, u.id)) : eq(moments.authorKey, myKey), visible))
			.orderBy(desc(moments.createdAt))
			.limit(300),
	]);
	const reacted = new Map<
		number,
		{ moment: (typeof reactedRows)[number]["moment"]; song: (typeof reactedRows)[number]["song"]; kinds: Reaction[]; at: Date }
	>();
	for (const r of reactedRows) {
		const e = reacted.get(r.moment.id) ?? { moment: r.moment, song: r.song, kinds: [], at: r.at };
		if (!e.kinds.includes(r.kind)) e.kinds.push(r.kind);
		reacted.set(r.moment.id, e);
	}
	const [pending] = u ? await db(c.env).select().from(pendingDeletions).where(eq(pendingDeletions.userId, u.id)).limit(1) : [];
	return c.json({
		user: u ? { name: u.name, email: u.email, image: u.image ?? null } : null,
		deletion: pending ? { purgeAt: pending.purgeAt } : null,
		reacted: [...reacted.values()].map((e) => ({ ...e.moment, song: e.song, kinds: e.kinds, at: e.at })),
		mine: mineRows.map((r) => ({ ...r.moment, song: r.song })),
	});
});

// コレクションの「自分の棚」。ログインしている人だけが持てる（web と iOS で同じもの）
const SHELF_MAX = 20;
const SHELF_SONGS_MAX = 100;
const SHELF_NAME_MAX = 20;
const SHELF_ID = /^[0-9a-f-]{36}$/;

const shelfName = (v: unknown) => {
	if (typeof v !== "string") return null;
	const name = v.trim().replace(/\s+/g, " ");
	const len = [...name].length;
	return len >= 1 && len <= SHELF_NAME_MAX ? name : null;
};

// 棚（並び順）と、その中の曲（並び順）
const shelvesOf = async (env: Env, owner: string, only?: string) => {
	const list = await db(env)
		.select({ id: shelves.id, name: shelves.name })
		.from(shelves)
		.where(only ? and(eq(shelves.ownerKey, owner), eq(shelves.id, only)) : eq(shelves.ownerKey, owner))
		.orderBy(shelves.position, shelves.createdAt);
	if (list.length === 0) return [];
	const items = await db(env)
		.select({ shelfId: shelfItems.shelfId, song: songs })
		.from(shelfItems)
		.innerJoin(songs, eq(shelfItems.songId, songs.id))
		.where(
			inArray(
				shelfItems.shelfId,
				list.map((s) => s.id),
			),
		)
		.orderBy(shelfItems.position);
	return list.map((s) => ({ ...s, songs: items.filter((i) => i.shelfId === s.id).map((i) => i.song) }));
};

const LOGIN_FIRST = { error: "ログインすると、自分の棚を作れます" } as const;
const NOT_FOUND = { error: "見つかりません" } as const;
const NAME_RULE = { error: `棚の名前は1〜${SHELF_NAME_MAX}文字にしてください` } as const;

// 棚の API はここにまとめ、ログインの確認を1か所で挟む（足した API が確認を書き忘れて素通りしないように）
const shelvesApi = new Hono<{ Bindings: Bindings; Variables: { owner: string } }>();

shelvesApi.use("*", async (c, next) => {
	const u = await currentUser(c.env, c.req.raw.headers);
	if (!u) return c.json(LOGIN_FIRST, 401);
	c.set("owner", `user:${u.id}`);
	await next();
});

// :id の付く API（/:id と /:id/songs）。形がおかしい id は、あるかどうかも見せずに 404
shelvesApi.use("/:id/*", async (c, next) => {
	if (!SHELF_ID.test(c.req.param("id"))) return c.json(NOT_FOUND, 404);
	await next();
});

shelvesApi.get("/", async (c) => c.json({ shelves: await shelvesOf(c.env, c.get("owner")) }));

shelvesApi.post("/", async (c) => {
	const owner = c.get("owner");
	const input = await c.req.json<{ name?: unknown }>().catch(() => null);
	const name = shelfName(input?.name);
	if (!name) return c.json(NAME_RULE, 400);
	const id = crypto.randomUUID();
	// 数える・いちばん下の位置を決める・足すを1つの文で行う（同時に作られても20個を超えないように）
	const done = await c.env.DB.prepare(
		`INSERT INTO shelves (id, owner_key, name, position)
		SELECT ?1, ?2, ?3, (SELECT coalesce(max(position), -1) + 1 FROM shelves WHERE owner_key = ?2)
		WHERE (SELECT count(*) FROM shelves WHERE owner_key = ?2) < ?4`,
	)
		.bind(id, owner, name, SHELF_MAX)
		.run();
	if (done.meta.changes === 0) return c.json({ error: `棚は${SHELF_MAX}個までです` }, 400);
	return c.json({ shelf: { id, name, songs: [] } });
});

shelvesApi.patch("/:id", async (c) => {
	const owner = c.get("owner");
	const id = c.req.param("id");
	const input = await c.req.json<{ name?: unknown }>().catch(() => null);
	const name = shelfName(input?.name);
	if (!name) return c.json(NAME_RULE, 400);
	const done = await db(c.env)
		.update(shelves)
		.set({ name })
		.where(and(eq(shelves.id, id), eq(shelves.ownerKey, owner)))
		.returning({ id: shelves.id });
	if (done.length === 0) return c.json(NOT_FOUND, 404);
	const [shelf] = await shelvesOf(c.env, owner, id);
	return c.json({ shelf });
});

// 消す文そのものに持ち主の条件を付ける（確かめてから消すまでの間に何が起きても、ほかの人の棚は消えない）
shelvesApi.delete("/:id", async (c) => {
	const owner = c.get("owner");
	const id = c.req.param("id");
	const [, done] = await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM shelf_items WHERE shelf_id = ?1 AND EXISTS (SELECT 1 FROM shelves WHERE id = ?1 AND owner_key = ?2)").bind(id, owner),
		c.env.DB.prepare("DELETE FROM shelves WHERE id = ?1 AND owner_key = ?2").bind(id, owner),
	]);
	if (done.meta.changes === 0) return c.json(NOT_FOUND, 404);
	return c.json({ ok: true });
});

// 中身と並びをまるごと置き換える（置く・並べ替える・外すを1つで扱う）
shelvesApi.put("/:id/songs", async (c) => {
	const owner = c.get("owner");
	const id = c.req.param("id");
	const input = await c.req.json<{ songIds?: unknown }>().catch(() => null);
	const ids = input?.songIds;
	if (!Array.isArray(ids) || !ids.every((v): v is string => typeof v === "string" && v.length > 0 && v.length <= 64)) {
		return c.json({ error: "曲の並びが正しくありません" }, 400);
	}
	if (new Set(ids).size !== ids.length) return c.json({ error: "同じ曲は1つの棚に1回だけ置けます" }, 400);
	if (ids.length > SHELF_SONGS_MAX) return c.json({ error: `1つの棚に置けるのは${SHELF_SONGS_MAX}曲までです` }, 400);
	const [found] = await db(c.env)
		.select({ id: shelves.id })
		.from(shelves)
		.where(and(eq(shelves.id, id), eq(shelves.ownerKey, owner)))
		.limit(1);
	if (!found) return c.json(NOT_FOUND, 404);
	if (ids.length > 0) {
		const known = await db(c.env).select({ id: songs.id }).from(songs).where(inArray(songs.id, ids));
		if (known.length !== ids.length) return c.json({ error: "知らない曲が入っています" }, 400);
	}
	// 書く文にも持ち主の条件を付ける（確かめた後に棚が消されていたら、何も書かずに 404 になる）
	const mine = "EXISTS (SELECT 1 FROM shelves WHERE id = ?1 AND owner_key = ?2)";
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM shelf_items WHERE shelf_id = ?1 AND ${mine}`).bind(id, owner),
		...ids.map((songId, i) =>
			c.env.DB.prepare(`INSERT INTO shelf_items (shelf_id, song_id, position) SELECT ?1, ?3, ?4 WHERE ${mine}`).bind(id, owner, songId, i),
		),
	]);
	const [shelf] = await shelvesOf(c.env, owner, id);
	if (!shelf) return c.json(NOT_FOUND, 404);
	return c.json({ shelf });
});

app.route("/api/shelves", shelvesApi);

app.get("/api/ranking", async (c) => {
	const periodParam = c.req.query("period");
	const period: Period = periodParam === "month" || periodParam === "all" ? periodParam : "week";
	const kindParam = c.req.query("kind");
	if (kindParam !== undefined && kindParam !== "all" && !isKind(kindParam)) {
		return c.json({ error: "種類が正しくありません" }, 400);
	}
	const kind = isKind(kindParam) ? kindParam : null;
	const type = c.req.query("type") === "songs" ? "songs" : "moments";
	const offsetParam = c.req.query("offset");
	const limitParam = c.req.query("limit");
	const offset = offsetParam === undefined ? 0 : Number(offsetParam);
	const asked = limitParam === undefined ? RANKING_SIZE : Number(limitParam);
	if (!Number.isInteger(offset) || offset < 0 || offset >= RANKING_MAX) return c.json({ error: "offset が正しくありません" }, 400);
	if (!Number.isInteger(asked) || asked < 1 || asked > RANKING_PAGE_MAX) return c.json({ error: "limit が正しくありません" }, 400);
	// 100位より先は返さない
	const limit = Math.min(asked, RANKING_MAX - offset);
	// 1件多く読んで、続きがあるかを決める（100位に着いたら続きはない）
	const more = <T>(rows: T[]) => ({ rows: rows.slice(0, limit), hasMore: rows.length > limit && offset + limit < RANKING_MAX });
	const since = periodStart(period);
	const kindFilter = kind ? eq(moments.kind, kind) : undefined;

	if (type === "moments") {
		const n = since ? sql<number>`count(${likes.id})` : moments.likes;
		const base = db(c.env).select({ moment: publicMoment, song: songs, n }).from(moments).innerJoin(songs, eq(moments.songId, songs.id));
		const read = since
			? await base
					.innerJoin(likes, eq(likes.momentId, moments.id))
					.where(and(visible, kindFilter, sql`${likes.createdAt} >= ${Math.floor(since.getTime() / 1000)}`))
					.groupBy(moments.id)
					.orderBy(desc(n), desc(moments.createdAt), desc(moments.id))
					.limit(limit + 1)
					.offset(offset)
			: await base
					.where(and(visible, kindFilter))
					.orderBy(desc(moments.likes), desc(moments.createdAt), desc(moments.id))
					.limit(limit + 1)
					.offset(offset);
		const { rows, hasMore } = more(read);
		return c.json({
			period,
			kind,
			type,
			since,
			hasMore,
			moments: await withReactions(
				c.env,
				rows.map((r) => ({ ...r.moment, song: r.song, periodLikes: Number(r.n) })),
			),
		});
	}

	const sinceSec = since ? Math.floor(since.getTime() / 1000) : 0;
	const [posted, liked] = await Promise.all([
		db(c.env)
			.select({ songId: moments.songId, n: count() })
			.from(moments)
			.where(and(visible, kindFilter, sql`${moments.createdAt} >= ${sinceSec}`))
			.groupBy(moments.songId),
		db(c.env)
			.select({ songId: moments.songId, n: count() })
			.from(likes)
			.innerJoin(moments, eq(likes.momentId, moments.id))
			.where(and(visible, kindFilter, sql`${likes.createdAt} >= ${sinceSec}`))
			.groupBy(moments.songId),
	]);
	const score = new Map<string, { posts: number; likes: number }>();
	for (const r of posted) score.set(r.songId, { posts: r.n, likes: 0 });
	for (const r of liked) score.set(r.songId, { posts: score.get(r.songId)?.posts ?? 0, likes: r.n });
	const { rows: ranked, hasMore } = more(
		[...score.entries()]
			.map(([songId, v]) => ({ songId, ...v, score: v.posts + v.likes }))
			// 同じ点のときも並びが変わらないように（続きを読んだときに重なったり抜けたりしないように）
			.sort((a, b) => b.score - a.score || (a.songId < b.songId ? -1 : a.songId > b.songId ? 1 : 0))
			.slice(offset, offset + limit + 1),
	);
	if (ranked.length === 0) return c.json({ period, kind, type, since, hasMore: false, songs: [] });

	const ids = ranked.map((r) => r.songId);
	const [songRows, momentRows] = await Promise.all([
		db(c.env).select().from(songs).where(inArray(songs.id, ids)),
		db(c.env)
			.select(publicMoment)
			.from(moments)
			.where(and(visible, kindFilter, inArray(moments.songId, ids)))
			.orderBy(desc(moments.likes), desc(moments.createdAt)),
	]);
	const songById = new Map(songRows.map((s) => [s.id, s]));
	const topMoment = new Map<string, (typeof momentRows)[number]>();
	for (const m of momentRows) if (!topMoment.has(m.songId)) topMoment.set(m.songId, m);

	return c.json({
		period,
		kind,
		type,
		since,
		hasMore,
		songs: ranked.flatMap((r) => {
			const song = songById.get(r.songId);
			return song ? [{ song, posts: r.posts, likes: r.likes, score: r.score, sample: topMoment.get(r.songId) ?? null }] : [];
		}),
	});
});

// 切り抜く画面で、文字を打つ前から選べる「いま人気の曲」の番号
app.get("/api/popular-songs", async (c) => {
	try {
		return c.json({ ids: await mostPlayedIds() }, 200, { "Cache-Control": "public, max-age=3600" });
	} catch {
		return c.json({ error: "人気の曲を読めませんでした" }, 502);
	}
});

// 切り抜きのある曲を SONGS_SIZE 曲ずつ返す。続きは offset を付けて読む。total は全部の曲の数
app.get("/api/songs", async (c) => {
	const kind = c.req.query("kind");
	if (kind !== undefined && !isKind(kind)) return c.json({ error: "種類が正しくありません" }, 400);
	const sort = c.req.query("sort") === "popular" ? "popular" : "new";
	const offset = Number(c.req.query("offset") ?? 0);
	if (!Number.isSafeInteger(offset) || offset < 0) return c.json({ error: "続きの位置が正しくありません" }, 400);
	const rows = await db(c.env)
		.select(publicMoment)
		.from(moments)
		.where(kind ? and(visible, eq(moments.kind, kind)) : visible)
		.orderBy(desc(moments.createdAt), desc(moments.id))
		.limit(INDEX_SCAN);

	type Entry = {
		songId: string;
		total: number;
		score: number;
		lastAt: number;
		kinds: Partial<Record<MomentKind, number>>;
		top: (typeof rows)[number];
		marks: { seconds: number; endSeconds: number; kind: MomentKind }[];
	};
	const bySong = new Map<string, Entry>();
	for (const m of rows) {
		const e = bySong.get(m.songId) ?? {
			songId: m.songId,
			total: 0,
			score: 0,
			lastAt: new Date(m.createdAt).getTime(),
			kinds: {},
			top: m,
			marks: [],
		};
		e.total += 1;
		e.score += 1 + m.likes;
		e.kinds[m.kind] = (e.kinds[m.kind] ?? 0) + 1;
		if (m.likes > e.top.likes) e.top = m;
		e.marks.push({ seconds: m.seconds, endSeconds: m.endSeconds, kind: m.kind });
		bySong.set(m.songId, e);
	}
	const total = bySong.size;
	const entries = [...bySong.values()].sort((a, b) => (sort === "popular" ? b.score - a.score : b.lastAt - a.lastAt)).slice(offset, offset + SONGS_SIZE);
	if (entries.length === 0) return c.json({ songs: [], total });
	const songRows = await db(c.env)
		.select()
		.from(songs)
		.where(
			inArray(
				songs.id,
				entries.map((e) => e.songId),
			),
		);
	const songById = new Map(songRows.map((s) => [s.id, s]));
	return c.json({
		songs: entries.flatMap((e) => {
			const song = songById.get(e.songId);
			return song ? [{ song, total: e.total, score: e.score, kinds: e.kinds, top: e.top, marks: e.marks }] : [];
		}),
		total,
	});
});

// アーティストの曲。cool にある曲を、切り抜きの多い順に返す（切り抜きのない曲は others）。web と iOS の「曲を探す」で使う
const ARTIST_ID = /^\d{1,20}$/;
app.get("/api/artists/:id", async (c) => {
	const id = c.req.param("id");
	if (!ARTIST_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const songRows = await db(c.env).select().from(songs).where(eq(songs.artistId, id)).limit(200);
	if (songRows.length === 0) return c.json({ artist: null, songs: [], others: [] });
	const rows = await db(c.env)
		.select(publicMoment)
		.from(moments)
		.where(
			and(
				visible,
				// 曲の番号を並べて渡すと、曲の多いアーティストで D1 の上限（100個）を超えるので、DB の中で選ぶ
				inArray(moments.songId, db(c.env).select({ id: songs.id }).from(songs).where(eq(songs.artistId, id))),
			),
		)
		.limit(INDEX_SCAN);
	type Entry = {
		total: number;
		score: number;
		kinds: Partial<Record<MomentKind, number>>;
		top: (typeof rows)[number];
		marks: { seconds: number; endSeconds: number; kind: MomentKind }[];
	};
	const bySong = new Map<string, Entry>();
	for (const m of rows) {
		const e = bySong.get(m.songId) ?? { total: 0, score: 0, kinds: {}, top: m, marks: [] };
		e.total += 1;
		e.score += 1 + m.likes;
		e.kinds[m.kind] = (e.kinds[m.kind] ?? 0) + 1;
		if (m.likes > e.top.likes) e.top = m;
		e.marks.push({ seconds: m.seconds, endSeconds: m.endSeconds, kind: m.kind });
		bySong.set(m.songId, e);
	}
	const clipped = songRows
		.flatMap((song) => {
			const e = bySong.get(song.id);
			return e ? [{ song, total: e.total, score: e.score, kinds: e.kinds, top: e.top, marks: e.marks }] : [];
		})
		.sort((a, b) => b.total - a.total || b.score - a.score);
	return c.json({
		artist: { id, name: songRows[0].artistName },
		songs: clipped,
		others: songRows.filter((s) => !bySong.has(s.id)),
	});
});

app.post("/api/moments/:id/report", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const input = await c.req.json<{ reason?: unknown }>().catch(() => null);
	const reason = REPORT_REASONS.find((r) => r === input?.reason);
	if (!reason) return c.json({ error: "理由を選んでください" }, 400);
	const [target] = await db(c.env)
		.select({ id: moments.id, body: moments.body, title: songs.title, artist: songs.artistName })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(eq(moments.id, Number(id)))
		.limit(1);
	if (!target) return c.json({ error: "見つかりません" }, 404);
	const u = await currentUser(c.env, c.req.raw.headers);
	const reporterKey = u ? `user:${u.id}` : `ip:${await ipKeyOf((n) => c.req.header(n))}`;
	const added = await db(c.env)
		.insert(reports)
		.values({ momentId: target.id, reason, reporterKey })
		.onConflictDoNothing()
		.returning({ momentId: reports.momentId });
	const [{ n }] = await db(c.env)
		.select({ n: sql<number>`count(DISTINCT ${reports.reporterKey})` })
		.from(reports)
		.where(eq(reports.momentId, target.id));
	// 前に報告した人がもう一度押しただけでは隠さない（運営が見て表に戻した切り抜きが、知らせもなくまた隠れるため）
	const hide = added.length > 0 && n >= AUTO_HIDE_REPORTS;
	if (hide) await db(c.env).update(moments).set({ hidden: true }).where(eq(moments.id, target.id));
	// 24時間以内に見て対応するため、すぐ知らせる。同じ人が同じ切り抜きを報告し直したときは知らせない
	if (added.length > 0) {
		await notifySlack(
			c,
			`*モルソの切り抜きが報告されました*（${n}人目${hide ? "・自動で非表示にしました" : ""}）\n理由: ${reason}\n曲: ${slackText(`${target.title} / ${target.artist}`)}${target.body ? `\n一言: ${slackText(target.body)}` : ""}\n${new URL(`/c/${target.id}`, c.req.url).href}`,
		);
	}
	return c.json({ ok: true });
});

app.post("/api/contact", async (c) => {
	const { success } = await c.env.POST_LIMIT.limit({ key: clientKey((n) => c.req.header(n)) });
	if (!success) return c.json(TOO_MANY, 429);
	const input = await c.req.json<{ body?: unknown; replyTo?: unknown }>().catch(() => null);
	const body = typeof input?.body === "string" ? input.body.trim() : "";
	const replyTo = typeof input?.replyTo === "string" ? input.replyTo.trim() : "";
	if (body.length === 0 || body.length > CONTACT_MAX) {
		return c.json({ error: `内容は1〜${CONTACT_MAX}文字で書いてください` }, 400);
	}
	if (replyTo.length > REPLY_MAX) return c.json({ error: `連絡先は${REPLY_MAX}文字までです` }, 400);
	await db(c.env).insert(contacts).values({ body, replyTo });
	await notifySlack(c, `*モルソに問い合わせ*\n${slackText(body)}${replyTo ? `\n\n連絡先: ${slackText(replyTo)}` : ""}`);
	return c.json({ ok: true }, 201);
});

const EVENT_BATCH = 40;
const EVENT_KEEP_MS = 90 * 86400000;
const EVENT_DETAIL = /^[a-z0-9_-]{0,20}$/;
const isEventName = (v: unknown): v is EventName => typeof v === "string" && (EVENT_NAMES as readonly string[]).includes(v);

const isSelf = async (env: Bindings, headers: Headers) => {
	const list = (env.SELF_EMAILS ?? "")
		.split(",")
		.map((e) => e.trim().toLowerCase())
		.filter(Boolean);
	if (!list.length) return false;
	const u = await currentUser(env, headers).catch(() => null);
	return !!u?.email && list.includes(u.email.toLowerCase());
};

app.post("/api/events", async (c) => {
	const input = await c.req.json<{ deviceId?: unknown; events?: unknown }>().catch(() => null);
	if (typeof input?.deviceId !== "string" || !DEVICE_ID.test(input.deviceId) || !Array.isArray(input.events)) {
		return c.json({ error: "記録の形が違います" }, 400);
	}
	// 巡回のボットは数えない。断ると送り直されることがあるので、受け取ったふりをして捨てる
	if (isBot(c.req.header("User-Agent"), c.req.raw.cf?.asn)) return c.body(null, 204);
	// 作った本人がログインして使っている分は数えない（SELF_EMAILS にカンマ区切りで置く）
	if (await isSelf(c.env, c.req.raw.headers)) return c.body(null, 204);
	const actor = await authorKeyOf(input.deviceId);
	const rows = input.events
		.slice(0, EVENT_BATCH)
		.filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
		.filter((e) => isEventName(e.name))
		.map((e) => ({
			name: e.name as EventName,
			actor,
			momentId: Number.isSafeInteger(e.momentId) && (e.momentId as number) > 0 ? (e.momentId as number) : null,
			songId: typeof e.songId === "string" && SONG_ID.test(e.songId) ? e.songId : null,
			detail: typeof e.detail === "string" && EVENT_DETAIL.test(e.detail) ? e.detail : "",
		}));
	const d = db(c.env);
	// 1件に値を5個使う
	const [head, ...rest] = chunksForD1(rows, 5).map((part) => d.insert(events).values(part));
	if (head) await d.batch([head, ...rest]);
	return c.body(null, 204);
});

app.use("/api/admin/*", async (c, next) => {
	const { success } = await c.env.WRITE_LIMIT.limit({ key: `admin:${clientKey((n) => c.req.header(n))}` });
	if (!success) return c.json(TOO_MANY, 429);
	const token = c.env.ADMIN_TOKEN;
	const given = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
	if (!token || !sameText(given, token)) return c.json({ error: "管理用の鍵が違います" }, 401);
	await next();
});

app.get("/api/admin/reports", async (c) => {
	const counted = await db(c.env)
		.select({ momentId: reports.momentId, n: count(), lastAt: max(reports.createdAt) })
		.from(reports)
		.groupBy(reports.momentId)
		.orderBy(desc(max(reports.createdAt)))
		.limit(200);
	if (counted.length === 0) return c.json({ items: [] });
	const ids = counted.map((r) => r.momentId);
	const [momentRows, reasonRows] = await Promise.all([
		db(c.env)
			.select({ moment: { ...publicMoment, hidden: moments.hidden }, song: songs })
			.from(moments)
			.innerJoin(songs, eq(moments.songId, songs.id))
			.where(inArray(moments.id, ids)),
		db(c.env).select({ momentId: reports.momentId, reason: reports.reason }).from(reports).where(inArray(reports.momentId, ids)),
	]);
	const byId = new Map(momentRows.map((r) => [r.moment.id, r]));
	const reasons = new Map<number, Record<string, number>>();
	for (const r of reasonRows) {
		const m = reasons.get(r.momentId) ?? {};
		m[r.reason] = (m[r.reason] ?? 0) + 1;
		reasons.set(r.momentId, m);
	}
	return c.json({
		items: counted.flatMap((r) => {
			const row = byId.get(r.momentId);
			return row ? [{ ...row.moment, song: row.song, reports: r.n, lastReportAt: r.lastAt, reasons: reasons.get(r.momentId) ?? {} }] : [];
		}),
	});
});

app.post("/api/admin/moments/:id", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const input = await c.req.json<{ hidden?: unknown }>().catch(() => null);
	if (typeof input?.hidden !== "boolean") return c.json({ error: "hidden を指定してください" }, 400);
	const [row] = await db(c.env)
		.update(moments)
		.set({ hidden: input.hidden })
		.where(eq(moments.id, Number(id)))
		.returning({ id: moments.id, hidden: moments.hidden });
	if (!row) return c.json({ error: "見つかりません" }, 404);
	return c.json(row);
});

app.get("/api/admin/contacts", async (c) => {
	const rows = await db(c.env).select().from(contacts).orderBy(desc(contacts.createdAt), desc(contacts.id)).limit(200);
	return c.json({ items: rows });
});

app.post("/api/admin/contacts/:id", async (c) => {
	const id = c.req.param("id");
	if (!MOMENT_ID.test(id)) return c.json({ error: "見つかりません" }, 404);
	const input = await c.req.json<{ done?: unknown }>().catch(() => null);
	if (typeof input?.done !== "boolean") return c.json({ error: "done を指定してください" }, 400);
	const [row] = await db(c.env)
		.update(contacts)
		.set({ done: input.done })
		.where(eq(contacts.id, Number(id)))
		.returning({ id: contacts.id, done: contacts.done });
	if (!row) return c.json({ error: "見つかりません" }, 404);
	return c.json(row);
});

const jstDay = (d: Date) => new Date(d.getTime() + JST).toISOString().slice(0, 10);

app.post("/api/admin/stats", async (c) => {
	const input = await c.req.json<{ excludeEmails?: unknown }>().catch(() => null);
	const emails = Array.isArray(input?.excludeEmails)
		? input.excludeEmails.filter((v): v is string => typeof v === "string" && v.length <= 200).slice(0, 10)
		: [];
	const since = Math.floor((Date.now() - 14 * 86400000) / 1000);
	const [excludedRows, momentRows, likeRows, userRows, eventRows] = await Promise.all([
		emails.length ? db(c.env).select({ id: user.id }).from(user).where(inArray(user.email, emails)) : Promise.resolve([]),
		db(c.env)
			.select({
				id: moments.id,
				at: moments.createdAt,
				authorKey: moments.authorKey,
				userId: moments.userId,
				kind: moments.kind,
				seconds: moments.seconds,
				endSeconds: moments.endSeconds,
				likes: moments.likes,
				hidden: moments.hidden,
				title: songs.title,
				artist: songs.artistName,
			})
			.from(moments)
			.innerJoin(songs, eq(moments.songId, songs.id))
			.orderBy(desc(moments.createdAt)),
		db(c.env).select({ deviceId: likes.deviceId, at: likes.createdAt }).from(likes),
		db(c.env).select({ id: user.id, at: user.createdAt }).from(user),
		c.env.DB.prepare(
			"SELECT date(created_at, 'unixepoch', '+9 hours') AS day, name, actor, count(*) AS n FROM events WHERE created_at >= ?1 GROUP BY day, name, actor",
		)
			.bind(since)
			.all<{ day: string; name: EventName; actor: string; n: number }>()
			.then((r) => r.results),
	]);
	const excluded = new Set(excludedRows.map((r) => `user:${r.id}`));
	// 使われ方の記録は端末ごとなので、外すアカウントで投稿した・通知を登録した端末も外す
	const excludedIds = excludedRows.map((r) => r.id);
	const excludedDevices = excludedIds.length
		? await db(c.env).select({ key: pushDevices.authorKey }).from(pushDevices).where(inArray(pushDevices.userId, excludedIds))
		: [];
	const excludedActors = new Set(excludedDevices.map((r) => r.key));
	for (const m of momentRows) {
		if (m.userId && m.authorKey && excludedIds.includes(m.userId)) excludedActors.add(m.authorKey);
	}
	for (const key of excludedActors) excluded.add(`a:${key}`);
	const hashed = new Map<string, string>();
	const actorOfDevice = async (deviceId: string) => {
		if (deviceId.startsWith("user:")) return deviceId;
		let k = hashed.get(deviceId);
		if (!k) {
			k = `a:${await authorKeyOf(deviceId)}`;
			hashed.set(deviceId, k);
		}
		return k;
	};
	const today = jstDay(new Date());
	const days = Array.from({ length: 14 }, (_, i) => jstDay(new Date(Date.now() - (13 - i) * 86400000)));
	const perDay = new Map(days.map((d) => [d, { people: new Set<string>(), clips: 0, reactions: 0, accounts: 0 }]));
	const actorDays = new Map<string, Set<string>>();
	const touch = (actor: string, day: string) => {
		const set = actorDays.get(actor) ?? new Set<string>();
		set.add(day);
		actorDays.set(actor, set);
		perDay.get(day)?.people.add(actor);
	};
	let clips = 0;
	for (const m of momentRows) {
		const actor = m.userId ? `user:${m.userId}` : m.authorKey ? `a:${m.authorKey}` : `m:${m.id}`;
		if (excluded.has(actor)) continue;
		const day = jstDay(new Date(m.at));
		clips += 1;
		touch(actor, day);
		const d = perDay.get(day);
		if (d) d.clips += 1;
	}
	let reactions = 0;
	for (const l of likeRows) {
		const actor = await actorOfDevice(l.deviceId);
		if (excluded.has(actor)) continue;
		const day = jstDay(new Date(l.at));
		reactions += 1;
		touch(actor, day);
		const d = perDay.get(day);
		if (d) d.reactions += 1;
	}
	let accounts = 0;
	for (const u of userRows) {
		if (excluded.has(`user:${u.id}`)) continue;
		accounts += 1;
		const d = perDay.get(jstDay(new Date(u.at)));
		if (d) d.accounts += 1;
	}
	// 使われ方の記録：日ごとの来た人・また来た人と、操作ごとの回数・人数（直近14日）
	const visitDays = new Map<string, Set<string>>();
	const eventDays = new Map(days.map((d) => [d, { visitors: new Set<string>(), counts: {} as Record<string, number> }]));
	const eventTotals = Object.fromEntries(EVENT_NAMES.map((n) => [n, { count: 0, people: new Set<string>() }]));
	for (const r of eventRows) {
		if (excludedActors.has(r.actor)) continue;
		const d = eventDays.get(r.day);
		if (!d) continue;
		d.counts[r.name] = (d.counts[r.name] ?? 0) + r.n;
		eventTotals[r.name].count += r.n;
		eventTotals[r.name].people.add(r.actor);
		if (r.name === "visit") {
			d.visitors.add(r.actor);
			const set = visitDays.get(r.actor) ?? new Set<string>();
			set.add(r.day);
			visitDays.set(r.actor, set);
		}
	}
	const firstVisit = new Map([...visitDays].map(([a, set]) => [a, [...set].sort()[0]]));

	return c.json({
		today,
		excluded: excludedIds.length,
		events: {
			names: EVENT_NAMES,
			totals: {
				visitors: visitDays.size,
				returning: [...visitDays.values()].filter((s) => s.size >= 2).length,
				byName: Object.fromEntries(EVENT_NAMES.map((n) => [n, { count: eventTotals[n].count, people: eventTotals[n].people.size }])),
			},
			days: days.map((d) => {
				const v = eventDays.get(d)!;
				const visitors = [...v.visitors];
				return {
					day: d,
					visitors: visitors.length,
					newVisitors: visitors.filter((a) => firstVisit.get(a) === d).length,
					counts: v.counts,
				};
			}),
		},
		totals: {
			people: actorDays.size,
			returning: [...actorDays.values()].filter((s) => s.size >= 2).length,
			clips,
			reactions,
			accounts,
		},
		days: days.map((d) => {
			const v = perDay.get(d)!;
			return { day: d, people: v.people.size, clips: v.clips, reactions: v.reactions, accounts: v.accounts };
		}),
		recent: momentRows
			.filter((m) => !excluded.has(m.userId ? `user:${m.userId}` : `a:${m.authorKey}`))
			.slice(0, 10)
			.map((m) => ({
				id: m.id,
				at: m.at,
				title: m.title,
				artist: m.artist,
				kind: m.kind,
				seconds: m.seconds,
				endSeconds: m.endSeconds,
				reactions: m.likes,
				hidden: m.hidden,
				loggedIn: !!m.userId,
			})),
	});
});

mountNotices(app, { authorKeyOf, weekStart: () => periodStart("week") as Date });
mountPush(app, { authorKeyOf });
// ページの転送を、ページの中身を返す mountShare より先に置く
mountMove(app as unknown as Parameters<typeof mountMove>[0]);
mountShare(app as unknown as Parameters<typeof mountShare>[0]);

export default {
	fetch: app.fetch,
	scheduled: async (_event: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
		// 毎時0分：今週のランキング入りを知らせる（リアクションは付いたその場で届けている）。
		// 作り終えてから、まだ送っていないお知らせをプッシュで届ける（リアクションもここで1時間ぶんまとまる）
		ctx.waitUntil(
			makeRankingNotices(env, { weekStart: () => periodStart("week") as Date })
				.catch((e) => console.error("ranking notices", e))
				.then(() => sendPushes(env))
				.catch((e) => console.error("push", e)),
		);
		const { YOUTUBE_API_KEY: key } = env;
		if (key) ctx.waitUntil(refreshVideos(env, (ids) => fetchVideoDetails(key, ids)).catch((e) => console.error("refresh videos", String(e))));
		ctx.waitUntil(retrySlack(env).catch((e) => console.error("slack retry", String(e))));
		const due = await env.DB.prepare("SELECT user_id FROM pending_deletions WHERE purge_at <= ?1")
			.bind(Math.floor(Date.now() / 1000))
			.all<{ user_id: string }>();
		for (const row of due.results) ctx.waitUntil(purgeUser(env, row.user_id));
		ctx.waitUntil(
			env.DB.prepare("DELETE FROM events WHERE created_at < ?1")
				.bind(Math.floor((Date.now() - EVENT_KEEP_MS) / 1000))
				.run(),
		);
	},
} satisfies ExportedHandler<Bindings>;
