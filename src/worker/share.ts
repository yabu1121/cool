import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context, Hono } from "hono";
import { ImageResponse } from "workers-og";
import logoSvg from "../../brand/cool-logo.svg?raw";
import { moments, songs, type MomentKind } from "./db/schema";

const SITE = "cool";
const KIND_LABEL: Record<MomentKind, string> = {
	guitar: "ギターソロ",
	bass: "ベース",
	drums: "ドラム",
	lyrics: "歌詞が刺さる",
	vocal: "声",
	intro: "イントロ",
	riff: "リフ",
};
const MOMENT_ID = /^\d{1,12}$/;
const SONG_ID = /^\d{1,20}$/;
const IMAGE_TTL = 60 * 60 * 24 * 7;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const cut = (v: string, n: number) => (Array.from(v).length > n ? `${Array.from(v).slice(0, n - 1).join("")}…` : v);

type Meta = {
	title: string;
	description: string;
	url: string;
	image: string;
	imageAlt: string;
	jsonLd: unknown;
	summary: string;
};

const db = (env: Env) => drizzle(env.DB);

const loadMoment = async (env: Env, id: string) => {
	if (!MOMENT_ID.test(id)) return null;
	const [row] = await db(env)
		.select({ moment: moments, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(eq(moments.id, Number(id)), eq(moments.hidden, false)))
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
		.where(and(eq(moments.songId, id), eq(moments.hidden, false)));
	return { song, count: Number(n) };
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
		set('meta[property="og:url"]', meta.url),
		set('meta[property="og:image"]', meta.image),
		set('meta[property="og:image:alt"]', meta.imageAlt),
		set('meta[property="og:type"]', "article"),
	];
	let out = new HTMLRewriter()
		.on("title", { element: (el) => void el.setInnerContent(meta.title) })
		.on('link[rel="canonical"]', { element: (el) => void el.setAttribute("href", meta.url) })
		.on("head", { element: (el) => void el.append(`<script type="application/ld+json">${json}</script>`, { html: true }) })
		.on("body", {
			element: (el) => void el.prepend(`<noscript><p>${esc(meta.summary)}</p></noscript>`, { html: true }),
		});
	for (const a of attrs) out = out.on(a.selector, { element: (el) => void el.setAttribute("content", a.value) });
	const headers = new Headers(page.headers);
	headers.set("Cache-Control", "public, max-age=60");
	return out.transform(new Response(page.body, { status: 200, headers }));
};

const fontCache = new Map<string, ArrayBuffer>();

const loadFont = async (family: string, text: string) => {
	const key = `${family}:${text}`;
	const hit = fontCache.get(key);
	if (hit) return hit;
	const css = await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@700&text=${encodeURIComponent(text)}`).then((r) => r.text());
	const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
	if (!url) throw new Error(`font ${family}`);
	const data = await fetch(url).then((r) => r.arrayBuffer());
	if (fontCache.size > 50) fontCache.clear();
	fontCache.set(key, data);
	return data;
};

const logoUri = `data:image/svg+xml;base64,${btoa(logoSvg)}`;

const card = async (o: { title: string; artist: string; art: string | null; time: string | null; kind: string | null; note: string | null }) => {
	const title = cut(o.title, 28);
	const artist = cut(o.artist, 30);
	const note = o.note ? `「${cut(o.note, 34)}」` : "";
	const jpText = `${title}${artist}${o.kind ?? ""}${note}の切り抜き件`;
	const numText = `${o.time ?? ""}0123456789:–`;
	const [zen, quick] = await Promise.all([loadFont("Zen+Maru+Gothic", jpText), loadFont("Quicksand", numText)]);
	const art = o.art ? o.art.replace(/\d+x\d+bb/, "600x600bb") : null;
	const html = `
<div style="width:1200px;height:630px;display:flex;background:linear-gradient(180deg,#7CC6EE 0%,#BFE3F6 70%,#F7F8F9 100%);font-family:Zen;color:#2A323D;padding:56px;">
  <div style="display:flex;width:100%;height:100%;background:#FFFFFF;border-radius:48px;padding:44px;align-items:center;">
    <div style="display:flex;width:400px;height:400px;border-radius:200px;background:#E0EFF8;align-items:center;justify-content:center;flex-shrink:0;">
      <div style="display:flex;width:340px;height:340px;border-radius:170px;background-color:#2A323D;${art ? `background-image:url(${esc(art)});background-size:340px 340px;` : ""}"></div>
    </div>
    <div style="display:flex;flex-direction:column;margin-left:52px;flex:1;height:100%;justify-content:center;">
      ${o.kind ? `<div style="display:flex;align-self:flex-start;background:#FFD84D;border-radius:999px;padding:8px 22px;font-size:28px;margin-bottom:22px;">${esc(o.kind)}</div>` : ""}
      ${o.time ? `<div style="display:flex;font-family:Quicksand;font-size:72px;line-height:1;margin-bottom:22px;">${esc(o.time)}</div>` : ""}
      <div style="display:flex;font-size:48px;line-height:1.25;">${esc(title)}</div>
      <div style="display:flex;font-size:30px;color:#5B6675;margin-top:10px;">${esc(artist)}</div>
      ${note ? `<div style="display:flex;font-size:28px;margin-top:22px;">${esc(note)}</div>` : ""}
      <div style="display:flex;flex:1;"></div>
      <img src="${logoUri}" width="150" height="95" style="align-self:flex-end;" />
    </div>
  </div>
</div>`;
	return new ImageResponse(html, {
		width: 1200,
		height: 630,
		fonts: [
			{ name: "Zen", data: zen, weight: 700, style: "normal" },
			{ name: "Quicksand", data: quick, weight: 700, style: "normal" },
		],
	});
};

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
			return card({
				title: song.title,
				artist: song.artistName,
				art: song.artworkUrl,
				time: `${clock(moment.seconds)}–${clock(moment.endSeconds)}`,
				kind: KIND_LABEL[moment.kind],
				note: moment.body || null,
			});
		}),
	);

	app.get("/og/s/:file", (c) =>
		cached(c, async () => {
			const found = await loadSong(c.env, c.req.param("file").replace(/\.png$/, ""));
			if (!found) return null;
			return card({ title: found.song.title, artist: found.song.artistName, art: found.song.artworkUrl, time: null, kind: `切り抜き ${found.count}件`, note: null });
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
		return rewrite(c, {
			title,
			description,
			url,
			image: `${origin}/og/c/${moment.id}.png`,
			imageAlt: `${song.title} ${range} ${kind}`,
			summary: description,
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

	app.get("/songs/:id", async (c) => {
		const origin = new URL(c.req.url).origin;
		const found = await loadSong(c.env, c.req.param("id"));
		if (!found) {
			const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
			return new Response(page.body, { headers: page.headers });
		}
		const { song, count } = found;
		const title = `${song.title}（${song.artistName}）の切り抜き｜${SITE}`;
		const description = `${song.artistName}「${song.title}」のカッケー区間の切り抜き ${count}件。ギターソロ、ベース、声、イントロなど、みんなが切り抜いた区間を YouTube で聴けます。`;
		const url = `${origin}/songs/${song.id}`;
		return rewrite(c, {
			title,
			description,
			url,
			image: `${origin}/og/s/${song.id}.png`,
			imageAlt: `${song.title} ${song.artistName}`,
			summary: description,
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
				.where(eq(moments.hidden, false))
				.groupBy(moments.songId)
				.orderBy(desc(sql`max(${moments.createdAt})`))
				.limit(5000),
			db(c.env)
				.select({ id: moments.id, at: moments.createdAt })
				.from(moments)
				.where(eq(moments.hidden, false))
				.orderBy(desc(moments.createdAt))
				.limit(5000),
		]);
		const day = (v: number | Date) => new Date(typeof v === "number" ? v * 1000 : v).toISOString().slice(0, 10);
		const urls = [
			...["/", "/songs", "/ranking", "/terms", "/privacy"].map((p) => `<url><loc>${origin}${p}</loc></url>`),
			...songRows.map((s) => `<url><loc>${origin}/songs/${s.id}</loc><lastmod>${day(s.at)}</lastmod></url>`),
			...momentRows.map((m) => `<url><loc>${origin}/c/${m.id}</loc><lastmod>${day(m.at)}</lastmod></url>`),
		];
		return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, 200, {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		});
	});
};
