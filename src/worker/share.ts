import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context, Hono } from "hono";
import { CARD_VERSION, cardNameOf, clock, cut, esc, KIND_LABEL } from "./card-link";
import { moments, songs } from "./db/schema";
import { loadMoment, visible } from "./visible-moment";

const SITE = "モルソ";
// App Store の番号（index.html の apple-itunes-app と同じ）
const APP_ID = "6846746829";
const MOMENT_ID = /^\d{1,12}$/;
const SONG_ID = /^\d{1,20}$/;
// 曲のページの本文に並べる切り抜きの数（反応の多い順）
const CLIP_LIST_MAX = 50;

type Meta = {
	title: string;
	description: string;
	url: string;
	// og:url に入れる URL。柄の指定も残す（Facebook などは og:url を開き直して画像を決めるため）。なければ url と同じ
	shareUrl?: string;
	// なければ index.html のもの（サイトのカード）のまま
	image?: string;
	imageAlt?: string;
	jsonLd?: unknown;
	// iPhone の Safari の上に出る「開く」で、アプリに渡す行き先
	appUrl?: string;
	// 検索に出さない（中身のないページ）
	noindex?: boolean;
	// JavaScript を動かさない検索のロボット向けの本文（HTML）。画面には出ない
	body: string;
};

const db = (env: Env) => drizzle(env.DB);

const findMoment = async (env: Env, id: string) => (MOMENT_ID.test(id) ? loadMoment(env, Number(id)) : null);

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
	const json = meta.jsonLd ? JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c") : null;
	const set = (selector: string, value: string | undefined) => (value === undefined ? [] : [{ selector, value }]);
	const attrs = [
		...set('meta[name="description"]', meta.description),
		...set('meta[property="og:title"]', meta.title),
		...set('meta[property="og:description"]', meta.description),
		...set('meta[property="og:url"]', meta.shareUrl ?? meta.url),
		...set('meta[property="og:image"]', meta.image),
		...set('meta[property="og:image:alt"]', meta.imageAlt),
		...set('meta[property="og:type"]', meta.jsonLd ? "article" : undefined),
		...set('meta[name="apple-itunes-app"]', meta.appUrl && `app-id=${APP_ID}, app-argument=${meta.appUrl}`),
	];
	let out = new HTMLRewriter()
		.on("title", { element: (el) => void el.setInnerContent(meta.title) })
		.on('link[rel="canonical"]', { element: (el) => void el.setAttribute("href", meta.url) })
		.on("head", {
			element: (el) => {
				if (json) el.append(`<script type="application/ld+json">${json}</script>`, { html: true });
				if (meta.noindex) el.append(`<meta name="robots" content="noindex" />`, { html: true });
			},
		})
		.on("body", {
			element: (el) => void el.prepend(`<noscript>${meta.body}</noscript>`, { html: true }),
		});
	for (const a of attrs) out = out.on(a.selector, { element: (el) => void el.setAttribute("content", a.value) });
	const headers = new Headers(page.headers);
	headers.set("Cache-Control", "public, max-age=60");
	return out.transform(new Response(page.body, { status: 200, headers }));
};

// 中身が決まっているページ。index.html のままだと、正規の URL がトップになり、検索で別のページとして扱われない
const PAGES = [
	{
		path: "/songs",
		title: "曲を探す",
		description: "みんなが切り抜いた曲の一覧。曲名やアーティスト名、YouTube のリンクから曲を探して、好きな区間を聴いたり切り抜いたりできます。",
	},
	{ path: "/ranking", title: "ランキング", description: "今週・今月・全期間で、リアクションの多い切り抜きと、よく切り抜かれている曲のランキング。" },
	{ path: "/terms", title: "利用規約", description: "利用規約。" },
	{ path: "/privacy", title: "プライバシーポリシー", description: "プライバシーポリシー。" },
] as const;

export const mountShare = (app: Hono<{ Bindings: Env }>) => {
	// 共有カードの画像は cool-cards が返す。本番では Routes（wrangler.cards.json）で直接届き、ここは通らない。Routes のない環境ではここから渡す
	app.get("/og/*", (c) => c.env.CARD_WORKER.fetch(c.req.raw));

	app.get("/c/:id", async (c) => {
		const origin = new URL(c.req.url).origin;
		const row = await findMoment(c.env, c.req.param("id"));
		if (!row) return rewrite(c, null);
		const { moment, song } = row;
		const range = `${clock(moment.seconds)}–${clock(moment.endSeconds)}`;
		const kind = KIND_LABEL[moment.kind];
		const title = `${song.title}（${song.artistName}）の ${range}｜${SITE}`;
		const description = `${song.artistName}「${song.title}」の ${range} を「${kind}」として切り抜き。${moment.body ? `「${cut(moment.body, 60)}」` : ""}${SITE}で聴けます。`;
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
		// まだ切り抜きのない曲も、画面で開ける。検索には出さない
		if (!found) {
			const url = `${origin}${new URL(c.req.url).pathname}`;
			return rewrite(c, { title: `曲｜${SITE}`, description: "まだ切り抜きのない曲です。", url, body: "", noindex: true });
		}
		const { song, count, clips } = found;
		const title = `${song.title}（${song.artistName}）の切り抜き｜${SITE}`;
		const description = `${song.artistName}「${song.title}」のカッケー区間の切り抜き ${count}件。ギターソロ、ベース、声、イントロなど、みんなが切り抜いた区間を YouTube で聴けます。`;
		const url = `${origin}/songs/${song.id}`;
		return rewrite(c, {
			title,
			description,
			url,
			noindex: count === 0,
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

	for (const page of PAGES) {
		app.get(page.path, (c) =>
			rewrite(c, {
				title: `${page.title}｜${SITE}`,
				description: page.description,
				url: `${new URL(c.req.url).origin}${page.path}`,
				body: `<h1>${page.title}</h1><p>${page.description}</p>`,
			}),
		);
	}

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
			...["/", ...PAGES.map((p) => p.path)].map((p) => `<url><loc>${origin}${p}</loc></url>`),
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
