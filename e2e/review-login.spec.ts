import { expect, test } from "./fixtures";

// パスワードを試せる回数の枠にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.32.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

// e2e/server.sh が置く審査用の秘密
const REVIEW = { email: "review@example.com", password: "e2e-review-password-0000" };

test("審査用のログインを開けていることを auth-config で返す", async ({ request }) => {
	expect(((await (await request.get("/api/auth-config")).json()) as { review: boolean }).review).toBe(true);
});

test("メールかパスワードが違うと 401 で、ログインした扱いにならない", async ({ request }) => {
	expect((await request.post("/api/app/review-login", { data: { ...REVIEW, password: "e2e-review-password-0001" } })).status()).toBe(401);
	expect((await request.post("/api/app/review-login", { data: { ...REVIEW, email: "other@example.com" } })).status()).toBe(401);
	expect((await request.post("/api/app/review-login", { data: {} })).status()).toBe(401);
});

test("合っていればセッションの値が返り、それでログインした人の API が使える。2回目も同じアカウントに入る", async ({ request }) => {
	// メールは大文字と前後の空白を問わない
	const first = await request.post("/api/app/review-login", { data: { ...REVIEW, email: "  Review@Example.com " } });
	expect(first.status()).toBe(200);
	const { token } = (await first.json()) as { token: string };
	const headers = { Authorization: `Bearer ${token}` };
	expect((await request.get("/api/shelves", { headers })).status()).toBe(200);

	const made = (await (await request.post("/api/shelves", { headers, data: { name: "審査" } })).json()) as { shelf: { id: string } };
	const again = (await (await request.post("/api/app/review-login", { data: REVIEW })).json()) as { token: string };
	expect(again.token).not.toBe(token);
	const list = (await (await request.get("/api/shelves", { headers: { Authorization: `Bearer ${again.token}` } })).json()) as { shelves: { id: string }[] };
	expect(list.shelves.map((s) => s.id)).toContain(made.shelf.id);
});
