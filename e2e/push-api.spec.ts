import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures";
import { makeUser } from "./login";

// 書き込みの回数の上限にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.31.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

type Row = { device_id: string; token: string; environment: string; user_id: string | null; reaction: number; ranking: number; admin: number; quiet: number };

// ローカルの D1 から端末の行を読む
const rows = (where: string): Row[] => {
	const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", `SELECT * FROM push_devices WHERE ${where}`], {
		encoding: "utf8",
	});
	return (JSON.parse(out) as { results: Row[] }[])[0].results;
};

const newDevice = () => `e2e-${randomUUID()}`;
const newToken = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
const prefs = { reaction: true, ranking: false, admin: true, quiet: false };

test("形の合わない端末・トークン・送り先は 400", async ({ request }) => {
	const ok = { deviceId: newDevice(), token: newToken(), environment: "sandbox", prefs };
	expect((await request.post("/api/push/register", { data: { ...ok, deviceId: "x" } })).status()).toBe(400);
	expect((await request.post("/api/push/register", { data: { ...ok, token: "not-hex" } })).status()).toBe(400);
	expect((await request.post("/api/push/register", { data: { ...ok, token: "ab".repeat(10) } })).status()).toBe(400);
	expect((await request.post("/api/push/register", { data: { ...ok, environment: "staging" } })).status()).toBe(400);
	expect((await request.post("/api/push/unregister", { data: { deviceId: "x" } })).status()).toBe(400);
});

test("端末を登録し直すと知らせることが変わり、登録を消すと行がなくなる", async ({ request }) => {
	const deviceId = newDevice();
	const token = newToken();
	expect((await request.post("/api/push/register", { data: { deviceId, token, environment: "sandbox", prefs } })).status()).toBe(200);
	expect(rows(`device_id = '${deviceId}'`)).toMatchObject([{ token, environment: "sandbox", user_id: null, reaction: 1, ranking: 0, admin: 1, quiet: 0 }]);

	await request.post("/api/push/register", { data: { deviceId, token, environment: "production", prefs: { ...prefs, ranking: true, quiet: true } } });
	expect(rows(`device_id = '${deviceId}'`)).toMatchObject([{ environment: "production", ranking: 1, quiet: 1 }]);

	expect((await request.post("/api/push/unregister", { data: { deviceId } })).status()).toBe(200);
	expect(rows(`device_id = '${deviceId}'`)).toEqual([]);
});

test("ログインして登録するとその人に付き、ログアウトして登録し直すと外れる", async ({ request }) => {
	const me = makeUser();
	const deviceId = newDevice();
	const token = newToken();
	await request.post("/api/push/register", { headers: me.headers, data: { deviceId, token, environment: "sandbox", prefs } });
	expect(rows(`device_id = '${deviceId}'`)[0].user_id).toBe(me.id);
	await request.post("/api/push/register", { data: { deviceId, token, environment: "sandbox", prefs } });
	expect(rows(`device_id = '${deviceId}'`)[0].user_id).toBeNull();
});

test("同じトークンを別の端末 ID で登録すると、前の端末の行は消える", async ({ request }) => {
	const token = newToken();
	const before = newDevice();
	const after = newDevice();
	await request.post("/api/push/register", { data: { deviceId: before, token, environment: "sandbox", prefs } });
	await request.post("/api/push/register", { data: { deviceId: after, token, environment: "sandbox", prefs } });
	expect(rows(`token = '${token}'`).map((r) => r.device_id)).toEqual([after]);
});
