import type { Hono } from "hono";
import { createAuth, currentUser } from "./auth";

// cool.y4bu.net から morceau.y4bu.net への引っ越し。
// ページだけを転送し、/api・/app・/og・/.well-known は残す（1.0.3 までのアプリと、送られたカードの画像が cool を使い続けるため）
const OLD_ORIGIN = "https://cool.y4bu.net";
const NEW_ORIGIN = "https://morceau.y4bu.net";
// 転送されて来た印（src/react-app/move.ts が読んで、すぐ URL から消す）
const FROM_COOL = "#from-cool";
const MOVE_COOKIE = "cool_move";
const MOVE_PATH = "/app/move";
const MOVE_COOKIE_SECONDS = 60;

const hostOf = (url: string) => new URL(url).host;
const isOld = (url: string) => hostOf(url) === hostOf(OLD_ORIGIN);
const isNew = (url: string) => hostOf(url) === hostOf(NEW_ORIGIN);

export const movedUrl = (url: string) => {
	if (!isOld(url)) return null;
	const { pathname, search } = new URL(url);
	return `${NEW_ORIGIN}${pathname}${search}${FROM_COOL}`;
};

// 中身を index.html のまま返すページ。wrangler.json の run_worker_first にも同じものを並べる
const PLAIN_PAGES = ["/", "/post", "/me", "/settings", "/settings/*", "/contact", "/ranking/:kind"];
// 中身を作って返すページ（share.ts）
const SHARE_PAGES = ["/c/*", "/songs", "/songs/*", "/ranking", "/terms", "/privacy", "/sitemap.xml"];

const moveCookie = (value: string, maxAge: number) =>
	`${MOVE_COOKIE}=${value}; Domain=${hostOf(NEW_ORIGIN).split(".").slice(1).join(".")}; Path=${MOVE_PATH}; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

const readMoveCookie = (header: string | undefined) => new RegExp(`(?:^|;\\s*)${MOVE_COOKIE}=([A-Za-z0-9_-]{16,128})(?:;|$)`).exec(header ?? "")?.[1];

// cool に保存した値を読んで、そのまま morceau へ送るページ。
// 見えない枠では読めない（Safari は、同じ y4bu.net でも別のページの枠の中では保存した値を見せない）ので、画面ごと一度ここを通る
const SEND_PAGE = `const saved = {};
try {
	for (const k of Object.keys(localStorage)) if (k.startsWith("cool:")) saved[k] = localStorage.getItem(k);
} catch {}
const form = document.createElement("form");
form.method = "POST";
form.action = "${NEW_ORIGIN}${MOVE_PATH}";
const add = (name, value) => {
	const field = document.createElement("textarea");
	field.name = name;
	field.value = value;
	form.append(field);
};
add("saved", JSON.stringify(saved));
add("to", new URLSearchParams(location.search).get("to") ?? "/");
form.hidden = true;
document.body.append(form);
form.submit();`;

// 受け取った値を morceau 側に置いて、元のページへ進む。いまある値と合わせるのは画面側（src/react-app/move.ts）
const receivePage = (saved: string, to: string) => {
	const text = (v: string) => JSON.stringify(v).replace(/</g, "\\u003c");
	return `try {
	localStorage.setItem("cool:incoming", ${text(saved)});
} catch {}
location.replace(${text(to)});`;
};

const scriptPage = (script: string, headers = new Headers()) => {
	const nonce = crypto.randomUUID();
	headers.set("Content-Type", "text/html; charset=utf-8");
	headers.set("Cache-Control", "no-store");
	headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action ${NEW_ORIGIN}; frame-ancestors 'none'`);
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("X-Robots-Tag", "noindex");
	headers.set("Referrer-Policy", "strict-origin");
	return new Response(
		`<!doctype html><html lang="ja"><meta charset="utf-8"><title>モルソ</title><body><script nonce="${nonce}">${script}</script></body></html>`,
		{ headers },
	);
};

// 戻り先は morceau の中のページだけ。「//」で始まるパスは別のサイトと読まれるので、ドメインから付けて返す
export const safeUrl = (to: unknown) => {
	try {
		const url = new URL(typeof to === "string" ? to : "/", NEW_ORIGIN);
		return url.origin === NEW_ORIGIN ? `${NEW_ORIGIN}${url.pathname}${url.search}` : `${NEW_ORIGIN}/`;
	} catch {
		return `${NEW_ORIGIN}/`;
	}
};

export const mountMove = (app: Hono<{ Bindings: Env }>) => {
	for (const path of [...PLAIN_PAGES, ...SHARE_PAGES]) {
		app.get(path, async (c, next) => {
			const to = movedUrl(c.req.url);
			if (!to) return next();
			// 間違えたときに戻せるように、ブラウザには1時間だけ覚えさせる
			return new Response(null, { status: 301, headers: { Location: to, "Cache-Control": "private, max-age=3600" } });
		});
	}
	for (const path of PLAIN_PAGES) app.get(path, (c) => c.env.ASSETS.fetch(new Request(new URL("/", c.req.url), c.req.raw)));

	// ログインは、一度しか使えない短い鍵にして、両方のドメインで読める Cookie で渡す（URL には載せない）
	app.get(MOVE_PATH, async (c) => {
		if (!isOld(c.req.url)) return c.text("見つかりません", 404);
		const ott = await createAuth(c.env)
			.api.generateOneTimeToken({ headers: c.req.raw.headers })
			.catch(() => null);
		const headers = new Headers();
		if (ott?.token) headers.append("Set-Cookie", moveCookie(ott.token, MOVE_COOKIE_SECONDS));
		return scriptPage(SEND_PAGE, headers);
	});

	app.post(MOVE_PATH, async (c) => {
		// 受け取るのは cool のページから送られたものだけ（ほかのサイトから、値やログインを差し込ませない）
		if (!isNew(c.req.url) || c.req.header("Origin") !== OLD_ORIGIN) return c.text("見つかりません", 404);
		const form = await c.req.formData().catch(() => null);
		const saved = form?.get("saved");
		const headers = new Headers();
		headers.append("Set-Cookie", moveCookie("", 0));
		// こちらでもうログインしているなら、そのままにする。引き継げなかったときも、保存した値だけは渡す
		const token = readMoveCookie(c.req.header("Cookie"));
		if (token && !(await currentUser(c.env, c.req.raw.headers))) {
			const res = await createAuth(c.env, { origin: NEW_ORIGIN })
				.api.verifyOneTimeToken({ body: { token }, headers: c.req.raw.headers, asResponse: true })
				.catch(() => null);
			if (res?.ok) for (const cookie of res.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
		}
		return scriptPage(receivePage(typeof saved === "string" ? saved : "{}", safeUrl(form?.get("to"))), headers);
	});
};
