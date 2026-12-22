import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures";
import { makeUser } from "./login";

// 書き込みの回数の上限にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.34.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const SONG = "1648876333";

test("returns the same author id for one account across devices, without exposing the user id", async ({ request }) => {
	const me = makeUser();
	const post = async (headers?: Record<string, string>) => {
		const res = await request.post(`/api/songs/${SONG}/moments`, {
			headers,
			data: { seconds: 3, endSeconds: 9, kind: "vocal", deviceId: `e2e-${randomUUID()}` },
		});
		expect(res.status()).toBe(201);
		return (await res.json()) as { moment: { id: number; authorKey: string; authorId: string | null }; editToken: string };
	};
	const [phone, tablet, guest] = [await post(me.headers), await post(me.headers), await post()];
	expect(phone.moment.authorKey).not.toBe(tablet.moment.authorKey);
	expect(phone.moment.authorId).toBe(tablet.moment.authorId);
	expect(phone.moment.authorId).toBe(me.id.slice(0, 10));
	expect(guest.moment.authorId).toBeNull();
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; authorId: string | null }[] };
	expect(moments.find((m) => m.id === phone.moment.id)?.authorId).toBe(phone.moment.authorId);
	for (const p of [phone, tablet, guest]) await request.delete(`/api/moments/${p.moment.id}`, { data: { token: p.editToken } });
});
