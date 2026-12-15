import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, oneTimeToken } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import { account, session, user, verification } from "./db/auth-schema";
export { appleClientSecret, appleWebEnabled } from "./apple";

type AuthEnv = Env & {
	BETTER_AUTH_SECRET?: string;
	BETTER_AUTH_URL?: string;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	// Apple でサインイン。web は Services ID と鍵（.p8）が要る。アプリ（idToken）はバンドル ID だけで確かめられる
	APPLE_SERVICE_ID?: string;
	APPLE_TEAM_ID?: string;
	APPLE_KEY_ID?: string;
	APPLE_PRIVATE_KEY?: string;
	APPLE_APP_BUNDLE_ID?: string;
};

const APP_BUNDLE_ID = "net.y4bu.cool";

export const googleEnabled = (env: AuthEnv) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;

// appleSecret はログインの流れ（/api/auth/*）でだけ渡す。セッションを読むだけなら要らない
export const createAuth = (env: AuthEnv, opts: { appleSecret?: string } = {}) => {
	const bundleId = env.APPLE_APP_BUNDLE_ID || APP_BUNDLE_ID;
	return betterAuth({
		database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema: { user, session, account, verification } }),
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		// Apple はログインの戻りを appleid.apple.com からの POST で返す
		trustedOrigins: ["https://appleid.apple.com"],
		socialProviders: {
			...(googleEnabled(env) ? { google: { clientId: env.GOOGLE_CLIENT_ID as string, clientSecret: env.GOOGLE_CLIENT_SECRET as string } } : {}),
			apple: {
				// 先頭が web の Services ID。アプリの idToken はバンドル ID あてなので、両方を受ける
				clientId: env.APPLE_SERVICE_ID ? [env.APPLE_SERVICE_ID, bundleId] : bundleId,
				clientSecret: opts.appleSecret ?? "",
				appBundleIdentifier: bundleId,
				audience: env.APPLE_SERVICE_ID ? [env.APPLE_SERVICE_ID, bundleId] : [bundleId],
			},
		},
		plugins: [bearer(), oneTimeToken({ expiresIn: 3, disableClientRequest: true, storeToken: "hashed" })],
	});
};

export const currentUser = async (env: AuthEnv, headers: Headers) => {
	if (!env.BETTER_AUTH_SECRET) return null;
	const s = await createAuth(env).api.getSession({ headers });
	return s?.user ?? null;
};
