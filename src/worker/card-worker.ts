// 共有カードだけを受け持つ Worker（cool-cards）。描くのは重いので、フィードや API を返す Worker（cool）と分けている
import { and, count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";
import { cardNameOf } from "./card-link";
import { bakeMoment, momentImage, songImage, type Store } from "./card-store";
import { moments, songs } from "./db/schema";
import { loadMoment, visible } from "./visible-moment";

// cool が Queue に入れるもの。描く中身は受け取ったときに D1 から読むので、番号だけでよい
export type CardJob = {
	momentId: number;
};

const MOMENT_FILE = /^(\d{1,12})(?:\.png)?$/;
const SONG_FILE = /^(\d{1,20})(?:\.png)?$/;
const IMAGE_TTL = 60 * 60 * 24 * 7;

const app = new Hono<{ Bindings: Store }>();

const png = (c: Context, body: ReadableStream | ArrayBuffer) =>
	c.body(body, 200, { "Content-Type": "image/png", "Cache-Control": `public, max-age=${IMAGE_TTL}` });

// 消した・隠した切り抜きのカードを出さないように、R2 に置いてあっても先に D1 を見る
app.get("/og/c/:file", async (c) => {
	const id = c.req.param("file").match(MOMENT_FILE)?.[1];
	const row = id ? await loadMoment(c.env, Number(id)) : null;
	if (!row) return c.notFound();
	return png(c, await momentImage(c.env, row, cardNameOf(c.req.query("card")), (task) => c.executionCtx.waitUntil(task)));
});

app.get("/og/s/:file", async (c) => {
	const id = c.req.param("file").match(SONG_FILE)?.[1];
	if (!id) return c.notFound();
	const db = drizzle(c.env.DB);
	const [song] = await db.select().from(songs).where(eq(songs.id, id)).limit(1);
	if (!song) return c.notFound();
	const [{ n }] = await db
		.select({ n: count() })
		.from(moments)
		.where(and(eq(moments.songId, id), visible));
	return png(c, await songImage(c.env, song, n, (task) => c.executionCtx.waitUntil(task)));
});

export default {
	fetch: app.fetch,
	// 失敗したら例外のまま終える。Queue が間を空けてやり直す（wrangler.cards.json の retry_delay）
	queue: async (batch: MessageBatch<CardJob>, env: Store) => {
		for (const { body } of batch.messages) await bakeMoment(env, body.momentId);
	},
} satisfies ExportedHandler<Store, CardJob>;
