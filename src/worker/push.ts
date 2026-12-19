import type { Hono } from "hono";
import { and, eq, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { PUSH_ENVIRONMENTS, pushDevices } from "./db/schema";
import { currentUser } from "./auth";

// プッシュ通知。端末の登録（/api/push/*）

type PushEnv = Env;

type Deps = {
	authorKeyOf: (deviceId: string) => Promise<string>;
};

const db = (env: Env) => drizzle(env.DB);

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;
// APNs の端末トークン（16進）。今は64文字だが、長さは決まっていないので幅を持たせる
const TOKEN = /^[0-9a-f]{64,200}$/;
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
