// 手元で動かすだけの Worker（本番には出さない）。描くのは手元の CPU、読み書きする D1 と R2 は本番のもの
import { desc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { bakeMoment, type Store } from "../../src/worker/card-store";
import { moments } from "../../src/worker/db/schema";
import { visible } from "../../src/worker/visible-moment";

const app = new Hono<{ Bindings: Store }>();

app.get("/ids", async (c) => {
	const rows = await drizzle(c.env.DB).select({ id: moments.id }).from(moments).where(visible).orderBy(desc(moments.id));
	return c.json(rows.map((r) => r.id));
});

app.post("/bake/:id", async (c) => c.text(await bakeMoment(c.env, Number(c.req.param("id")))));

export default app;
