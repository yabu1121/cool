import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context, Hono } from "hono";
import { cardNameOf, clock, cut, esc, KIND_LABEL, momentCard, songCard } from "./cards";
import { moments, songs } from "./db/schema";

const SITE = "cool";
// App Store の番号（index.html の apple-itunes-app と同じ）
const APP_ID = "6846746829";
const MOMENT_ID = /^\d{1,12}$/;
const SONG_ID = /^\d{1,20}$/;
const IMAGE_TTL = 60 * 60 * 24 * 7;
// 曲のページの本文に並べる切り抜きの数（反応の多い順）
const CLIP_LIST_MAX = 50;

type Meta = {
	title: string;
	description: string;
	url: string;
	// og:url に入れる URL。柄の指定も残す（Facebook などは og:url を開き直して画像を決めるため）。なければ url と同じ
	shareUrl?: string;
	image: string;
	imageAlt: string;
	jsonLd: unknown;
	// iPhone の Safari の上に出る「開く」で、アプリに渡す行き先
	appUrl: string;
	// JavaScript を動かさない検索のロボット向けの本文（HTML）。画面には出ない
	body: string;
};

const db = (env: Env) => drizzle(env.DB);

// API（index.ts の visible）と同じ。隠したものと、削除の途中のものは出さない
const visible = and(eq(moments.hidden, false), eq(moments.deleting, false));

const loadMoment = async (env: Env, id: string) => {
	if (!MOMENT_ID.test(id)) return null;
	const [row] = await db(env)
		.select({ moment: moments, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(eq(moments.id, Number(id)), visible))
		.limit(1);
	return row ?? null;
};

const loadSong = async (env: Env, id: string) => {
	if (!SONG_ID.test(id)) return null;
	const [song] = await db(env).select().from(songs).where(eq(songs.id, id)).limit(1);
	if (!song) return null;
	const [{ n }] = await db(env)
		.select({ n: sql<number>`count(*)` })
		.from(moments)
		.where(and(eq(moments.songId, id), visible));
	const clips = await db(env)
		.select()
		.from(moments)
		.where(and(eq(moments.songId, id), visible))
		.orderBy(desc(moments.likes), desc(moments.createdAt))
		.limit(CLIP_LIST_MAX);
	return { song, count: Number(n), clips };
};

type Clip = typeof moments.$inferSelect;

// 切り抜き1本を「2:14–2:31 ギターソロ「一言」 反応 3」の1行にする
const clipLine = (m: Clip) => {
	const note = m.body ? ` 「${esc(cut(m.body, 60))}」` : "";
	return `<li><a href="/c/${m.id}">${clock(m.seconds)}–${clock(m.endSeconds)} ${KIND_LABEL[m.kind]}</a>${note} 反応 ${m.likes}</li>`;
};

const rewrite = async (c: Context<{ Bindings: Env }>, meta: Meta | null) => {
	const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
	if (!meta) return new Response(page.body, { status: 404, headers: page.headers });
	const json = JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c");
	const set = (selector: string, value: string) => ({ selector, value });
	const attrs = [
		set('meta[name="description"]', meta.description),
		set('meta[property="og:title"]', meta.title),
		set('meta[property="og:description"]', meta.description),
		set('meta[property="og:url"]', meta.shareUrl ?? meta.url),
		set('meta[property="og:image"]', meta.image),
		set('meta[property="og:image:alt"]', meta.imageAlt),
		set('meta[property="og:type"]', "article"),
		set('meta[name="apple-itunes-app"]', `app-id=${APP_ID}, app-argument=${meta.appUrl}`),
	];
	let out = new HTMLRewriter()
		.on("title", { element: (el) => void el.setInnerContent(meta.title) })
		.on('link[rel="canonical"]', { element: (el) => void el.setAttribute("href", meta.url) })
		.on("head", { element: (el) => void el.append(`<script type="application/ld+json">${json}</script>`, { html: true }) })
		.on("body", {
			element: (el) => void el.prepend(`<noscript>${meta.body}</noscript>`, { html: true }),
		});
	for (const a of attrs) out = out.on(a.selector, { element: (el) => void el.setAttribute("content", a.value) });
	const headers = new Headers(page.headers);
	headers.set("Cache-Control", "public, max-age=60");
	return out.transform(new Response(page.body, { status: 200, headers }));
};

// カードの柄を変えたら上げる。X などは画像を URL ごとに覚えているので、URL を変えて取り直させる
const CARD_VERSION = 3;

const cached = async (c: Context<{ Bindings: Env }>, make: () => Promise<Response | null>) => {
	const cache = caches.default;
	const key = new Request(c.req.url);
	const hit = await cache.match(key);
	if (hit) return hit;
	const made = await make();
	if (!made) return c.notFound();
	const res = new Response(made.body, { headers: { "Content-Type": "image/png", "Cache-Control": `public, max-age=${IMAGE_TTL}` } });
	c.executionCtx.waitUntil(cache.put(key, res.clone()));
	return res;
};

export const mountShare = (app: Hono<{ Bindings: Env }>) => {
	app.get("/og/c/:file", (c) =>
		cached(c, async () => {
			const row = await loadMoment(c.env, c.req.param("file").replace(/\.png$/, ""));
			if (!row) return null;
			const { moment, song } = row;
			return momentCard({
				id: moment.id,
				title: song.title,
				artist: song.artistName,
				kind: moment.kind,
				seconds: moment.seconds,
				endSeconds: moment.endSeconds,
				durationMs: song.durationMs,
				card: cardNameOf(c.req.query("card")),
			});
		}),
	);

	app.get("/og/s/:file", (c) =>
		cached(c, async () => {
			const found = await loadSong(c.env, c.req.param("file").replace(/\.png$/, ""));
			if (!found) return null;
			return songCard({ title: found.song.title, artist: found.song.artistName, count: found.count });
		}),
	);

	app.get("/c/:id", async (c) => {
		const origin = new URL(c.req.url).origin;
		const row = await loadMoment(c.env, c.req.param("id"));
		if (!row) return rewrite(c, null);
		const { moment, song } = row;
		const range = `${clock(moment.seconds)}–${clock(moment.endSeconds)}`;
		const kind = KIND_LABEL[moment.kind];
		const title = `${song.title}（${song.artistName}）の ${range}｜${SITE}`;
		const description = `${song.artistName}「${song.title}」の ${range} を「${kind}」として切り抜き。${moment.body ? `「${cut(moment.body, 60)}」` : ""}cool で聴けます。`;
		const url = `${origin}/c/${moment.id}`;
		// /c/123?card=wave のように、カードの柄を選んで送れる
		const card = cardNameOf(c.req.query("card"));
		return rewrite(c, {
			title,
			description,
			url,
			shareUrl: card ? `${url}?card=${card}` : url,
			appUrl: `cool://c/${moment.id}?from=link`,
			image: `${origin}/og/c/${moment.id}.png?v=${CARD_VERSION}${card ? `&card=${card}` : ""}`,
			imageAlt: `${song.title} ${range} ${kind}`,
			body: [
				`<h1>${esc(song.title)}（${esc(song.artistName)}）の ${range}</h1>`,
				`<p>${esc(description)}</p>`,
				moment.body ? `<blockquote>${esc(moment.body)}</blockquote>` : "",
				`<p>種類：${kind}　反応：${moment.likes}</p>`,
				`<p><a href="/songs/${esc(song.id)}">${esc(song.title)} のほかの切り抜き</a></p>`,
			].join(""),
			jsonLd: {
				"@context": "https://schema.org",
				"@type": "CreativeWork",
				name: `${song.title} ${range}`,
				url,
				inLanguage: "ja",
				dateCreated: new Date(moment.createdAt).toISOString(),
				genre: kind,
				text: moment.body || undefined,
				isPartOf: { "@id": `${origin}/#site` },
				about: {
					"@type": "MusicRecording",
					name: song.title,
					byArtist: { "@type": "MusicGroup", name: song.artistName },
					inAlbum: song.albumName ? { "@type": "MusicAlbum", name: song.albumName } : undefined,
					url: song.storeUrl ?? undefined,
				},
			},
		});
	});

	// 切り抜く画面（/cut）も同じ中身を返し、正規の URL は聴く画面にそろえる
	app.on("GET", ["/songs/:id", "/songs/:id/cut"], async (c) => {
		const origin = new URL(c.req.url).origin;
		const found = await loadSong(c.env, c.req.param("id"));
		if (!found) {
			const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
			return new Response(page.body, { headers: page.headers });
		}
		const { song, count, clips } = found;
		const title = `${song.title}（${song.artistName}）の切り抜き｜${SITE}`;
		const description = `${song.artistName}「${song.title}」のカッケー区間の切り抜き ${count}件。ギターソロ、ベース、声、イントロなど、みんなが切り抜いた区間を YouTube で聴けます。`;
		const url = `${origin}/songs/${song.id}`;
		return rewrite(c, {
			title,
			description,
			url,
			appUrl: `cool://songs/${song.id}?from=link`,
			image: `${origin}/og/s/${song.id}.png?v=${CARD_VERSION}`,
			imageAlt: `${song.title} ${song.artistName}`,
			body: [
				`<h1>${esc(song.title)}（${esc(song.artistName)}）の切り抜き</h1>`,
				`<p>${esc(description)}</p>`,
				song.albumName ? `<p>アルバム：${esc(song.albumName)}</p>` : "",
				clips.length ? `<ul>${clips.map(clipLine).join("")}</ul>` : "",
			].join(""),
			jsonLd: {
				"@context": "https://schema.org",
				"@type": "MusicRecording",
				name: song.title,
				url,
				byArtist: { "@type": "MusicGroup", name: song.artistName },
				inAlbum: song.albumName ? { "@type": "MusicAlbum", name: song.albumName } : undefined,
				duration: song.durationMs ? `PT${Math.round(song.durationMs / 1000)}S` : undefined,
			},
		});
	});

	app.get("/sitemap.xml", async (c) => {
		const origin = new URL(c.req.url).origin;
		const [songRows, momentRows] = await Promise.all([
			db(c.env)
				.select({ id: moments.songId, at: sql<number>`max(${moments.createdAt})` })
				.from(moments)
				.where(visible)
				.groupBy(moments.songId)
				.orderBy(desc(sql`max(${moments.createdAt})`))
				.limit(5000),
			db(c.env).select({ id: moments.id, at: moments.createdAt }).from(moments).where(visible).orderBy(desc(moments.createdAt)).limit(5000),
		]);
		const day = (v: number | Date) => new Date(typeof v === "number" ? v * 1000 : v).toISOString().slice(0, 10);
		const urls = [
			...["/", "/songs", "/ranking", "/terms", "/privacy"].map((p) => `<url><loc>${origin}${p}</loc></url>`),
			...songRows.map((s) => `<url><loc>${origin}/songs/${s.id}</loc><lastmod>${day(s.at)}</lastmod></url>`),
			...momentRows.map((m) => `<url><loc>${origin}/c/${m.id}</loc><lastmod>${day(m.at)}</lastmod></url>`),
		];
		return c.body(
			`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
			200,
			{
				"Content-Type": "application/xml; charset=utf-8",
				"Cache-Control": "public, max-age=3600",
			},
		);
	});
};
