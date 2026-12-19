// Apple でサインイン（web）に要る client secret を、.p8 の鍵から作る

type AppleEnv = {
	APPLE_SERVICE_ID?: string;
	APPLE_TEAM_ID?: string;
	APPLE_KEY_ID?: string;
	APPLE_PRIVATE_KEY?: string;
};

// web で Apple のログイン画面へ送れるか（アプリからのログインは鍵がなくても受けられる）
export const appleWebEnabled = (env: AppleEnv) => !!env.APPLE_SERVICE_ID && !!env.APPLE_TEAM_ID && !!env.APPLE_KEY_ID && !!env.APPLE_PRIVATE_KEY;

const base64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
const jsonPart = (v: unknown) => base64url(new TextEncoder().encode(JSON.stringify(v)));

// Apple に渡す client secret（ES256 の JWT）。最長6か月まで使えるが、1日で作り直す
const SECRET_TTL_S = 86400;
let appleSecret: { value: string; until: number } | null = null;
export const appleClientSecret = async (env: AppleEnv) => {
	if (!appleWebEnabled(env)) return "";
	const now = Math.floor(Date.now() / 1000);
	if (appleSecret && appleSecret.until > now + 600) return appleSecret.value;
	const value = await signEs256(env.APPLE_PRIVATE_KEY as string, env.APPLE_KEY_ID as string, {
		iss: env.APPLE_TEAM_ID,
		iat: now,
		exp: now + SECRET_TTL_S,
		aud: "https://appleid.apple.com",
		sub: env.APPLE_SERVICE_ID,
	});
	appleSecret = { value, until: now + SECRET_TTL_S };
	return appleSecret.value;
};

// .p8（PEM の PKCS#8）の鍵で ES256 の JWT を作る。Apple でサインインの client secret と、APNs の送信に使う
export const signEs256 = async (privateKey: string, keyId: string, claims: Record<string, unknown>) => {
	const pem = privateKey.replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "");
	const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));
	const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
	const head = jsonPart({ alg: "ES256", kid: keyId, typ: "JWT" });
	const body = jsonPart(claims);
	const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
	return `${head}.${body}.${base64url(new Uint8Array(sig))}`;
};
