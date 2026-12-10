import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, oneTimeToken } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import { account, session, user, verification } from "./db/auth-schema";

type AuthEnv = Env & {
	BETTER_AUTH_SECRET?: string;
	BETTER_AUTH_URL?: string;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
};

export const googleEnabled = (env: AuthEnv) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;

export const createAuth = (env: AuthEnv) =>
	betterAuth({
		database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema: { user, session, account, verification } }),
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		socialProviders: googleEnabled(env)
			? { google: { clientId: env.GOOGLE_CLIENT_ID as string, clientSecret: env.GOOGLE_CLIENT_SECRET as string } }
			: {},
		plugins: [bearer(), oneTimeToken({ expiresIn: 3, disableClientRequest: true, storeToken: "hashed" })],
	});

export const currentUser = async (env: AuthEnv, headers: Headers) => {
	if (!env.BETTER_AUTH_SECRET) return null;
	const s = await createAuth(env).api.getSession({ headers });
	return s?.user ?? null;
};
