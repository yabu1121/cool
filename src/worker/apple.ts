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
	const pem = (env.APPLE_PRIVATE_KEY as string).replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "");
	const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));
	const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
	const head = jsonPart({ alg: "ES256", kid: env.APPLE_KEY_ID, typ: "JWT" });
	const body = jsonPart({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + SECRET_TTL_S, aud: "https://appleid.apple.com", sub: env.APPLE_SERVICE_ID });
	const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
	appleSecret = { value: `${head}.${body}.${base64url(new Uint8Array(sig))}`, until: now + SECRET_TTL_S };
	return appleSecret.value;
};
