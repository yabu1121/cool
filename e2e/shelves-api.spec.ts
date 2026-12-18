import { expect, test } from "./fixtures";
import { makeUser } from "./login";

// 書き込みの回数の上限（回線ごとに1分20回）にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.30.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const firstSong = async (request: import("@playwright/test").APIRequestContext) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { songId: string }[] };
	return moments[0].songId;
};

test("自分の棚は、ログインしていないと 401", async ({ request }) => {
	expect((await request.get("/api/shelves")).status()).toBe(401);
	expect((await request.post("/api/shelves", { data: { name: "ドライブ" } })).status()).toBe(401);
});

test("棚を作り、名前を変え、曲を置いて並べ替え、外し、消せる。ほかの人の棚には触れない", async ({ request }) => {
	const me = makeUser();
	const other = makeUser();
	const song = await firstSong(request);

	const made = await request.post("/api/shelves", { headers: me.headers, data: { name: "  ドライブ用  " } });
	expect(made.status()).toBe(200);
	const { shelf } = (await made.json()) as { shelf: { id: string; name: string; songs: unknown[] } };
	expect(shelf).toMatchObject({ name: "ドライブ用", songs: [] });
	const second = ((await (await request.post("/api/shelves", { headers: me.headers, data: { name: "夜" } })).json()) as { shelf: { id: string } }).shelf;

	// 棚は作った順、曲は置いた順
	const put = await request.put(`/api/shelves/${shelf.id}/songs`, { headers: me.headers, data: { songIds: [song] } });
	expect(put.status()).toBe(200);
	expect(((await put.json()) as { shelf: { songs: { id: string }[] } }).shelf.songs.map((s) => s.id)).toEqual([song]);
	const list = (await (await request.get("/api/shelves", { headers: me.headers })).json()) as {
		shelves: { id: string; name: string; songs: { id: string; title: string }[] }[];
	};
	expect(list.shelves.map((s) => s.name)).toEqual(["ドライブ用", "夜"]);
	expect(list.shelves[0].songs[0].title).toBeTruthy();

	// 同じ曲を別の棚にも置ける。1つの棚に2回は置けない。知らない曲は 400
	expect((await request.put(`/api/shelves/${second.id}/songs`, { headers: me.headers, data: { songIds: [song] } })).status()).toBe(200);
	expect((await request.put(`/api/shelves/${shelf.id}/songs`, { headers: me.headers, data: { songIds: [song, song] } })).status()).toBe(400);
	expect((await request.put(`/api/shelves/${shelf.id}/songs`, { headers: me.headers, data: { songIds: ["no-such-song"] } })).status()).toBe(400);

	// 名前を変える。空や21文字は 400
	const renamed = await request.patch(`/api/shelves/${shelf.id}`, { headers: me.headers, data: { name: "朝" } });
	expect(((await renamed.json()) as { shelf: { name: string } }).shelf.name).toBe("朝");
	expect((await request.patch(`/api/shelves/${shelf.id}`, { headers: me.headers, data: { name: " " } })).status()).toBe(400);
	expect((await request.patch(`/api/shelves/${shelf.id}`, { headers: me.headers, data: { name: "あ".repeat(21) } })).status()).toBe(400);

	// ほかの人からは見えず、触れない
	const theirs = (await (await request.get("/api/shelves", { headers: other.headers })).json()) as { shelves: unknown[] };
	expect(theirs.shelves).toEqual([]);
	expect((await request.patch(`/api/shelves/${shelf.id}`, { headers: other.headers, data: { name: "x" } })).status()).toBe(404);
	expect((await request.put(`/api/shelves/${shelf.id}/songs`, { headers: other.headers, data: { songIds: [] } })).status()).toBe(404);
	expect((await request.delete(`/api/shelves/${shelf.id}`, { headers: other.headers })).status()).toBe(404);

	// 外す（空にする）・消す
	const emptied = await request.put(`/api/shelves/${shelf.id}/songs`, { headers: me.headers, data: { songIds: [] } });
	expect(((await emptied.json()) as { shelf: { songs: unknown[] } }).shelf.songs).toEqual([]);
	expect((await request.delete(`/api/shelves/${shelf.id}`, { headers: me.headers })).status()).toBe(200);
	const after = (await (await request.get("/api/shelves", { headers: me.headers })).json()) as { shelves: { name: string }[] };
	expect(after.shelves.map((s) => s.name)).toEqual(["夜"]);
});

test("棚は1人20個まで", async ({ request }) => {
	const me = makeUser();
	// 書き込みの回数の上限（回線ごと）に当たらないように、1回ずつ別の回線として送る
	const from = (i: number) => ({ ...me.headers, "CF-Connecting-IP": `10.20.${Math.floor(Math.random() * 250)}.${i}` });
	for (let i = 0; i < 20; i++) expect((await request.post("/api/shelves", { headers: from(i), data: { name: `棚${i}` } })).status()).toBe(200);
	expect((await request.post("/api/shelves", { headers: from(21), data: { name: "21個目" } })).status()).toBe(400);
});

test("同時に作っても、棚は20個を超えない", async ({ request }) => {
	const me = makeUser();
	const from = (i: number) => ({ ...me.headers, "CF-Connecting-IP": `10.40.${Math.floor(Math.random() * 250)}.${i}` });
	const sent = await Promise.all(Array.from({ length: 25 }, (_, i) => request.post("/api/shelves", { headers: from(i), data: { name: `棚${i}` } })));
	expect(sent.filter((r) => r.status() === 200)).toHaveLength(20);
	const { shelves } = (await (await request.get("/api/shelves", { headers: me.headers })).json()) as { shelves: unknown[] };
	expect(shelves).toHaveLength(20);
});

test("形のおかしい id や、ない棚は 404", async ({ request }) => {
	const me = makeUser();
	const missing = "00000000-0000-0000-0000-000000000000";
	expect((await request.patch("/api/shelves/abc", { headers: me.headers, data: { name: "x" } })).status()).toBe(404);
	expect((await request.put("/api/shelves/abc/songs", { headers: me.headers, data: { songIds: [] } })).status()).toBe(404);
	expect((await request.delete(`/api/shelves/${missing}`, { headers: me.headers })).status()).toBe(404);
	expect((await request.put(`/api/shelves/${missing}/songs`, { headers: me.headers, data: { songIds: [] } })).status()).toBe(404);
	// ログインしていなければ、id の形より先に 401
	expect((await request.delete("/api/shelves/abc")).status()).toBe(401);
});
