import { execFileSync } from "node:child_process";
import { type APIRequestContext, expect, test } from "@playwright/test";

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const sql = (command: string) => execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command]);

const COUNT = 65;
const base = 7_000_000_000 + Math.floor(Math.random() * 9_000_000) * 100;
const songIds = Array.from({ length: COUNT }, (_, i) => String(base + i));

// ほかのテストの一覧に混ざらないように、終わったら消す。2件ずつ同じ時刻にして、同じ時刻の途中で切れても抜けないことも見る
test.beforeAll(() => {
	const songRows = songIds.map((id) => `('${id}', 'e2e more ${id}', '${base}', 'e2e', 200000, 'aaaaaaaaaaa', 1)`);
	const momentRows = songIds.map((id, i) => `('${id}', 3, 9, 'vocal', '', 'e2e', 'e2e-more', ${1_000_000_000 + Math.floor(i / 2)})`);
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ${songRows.join(",")}; INSERT INTO moments (song_id, seconds, end_seconds, kind, body, author_name, edit_token, created_at) VALUES ${momentRows.join(",")};`,
	);
});

test.afterAll(() => {
	sql(`DELETE FROM moments WHERE edit_token = 'e2e-more'; DELETE FROM songs WHERE artist_id = '${base}';`);
});

type Feed = { moments: { id: number; songId: string }[]; next: string | null };

const readFeed = async (request: APIRequestContext) => {
	const pages: Feed[] = [];
	let next: string | null = null;
	do {
		const res = await request.get(`/api/moments${next ? `?before=${next}` : ""}`);
		expect(res.status()).toBe(200);
		const page = (await res.json()) as Feed;
		pages.push(page);
		next = page.next;
	} while (next && pages.length < 50);
	return pages;
};

test("feed can be read to the end without gaps or repeats", async ({ request }) => {
	const pages = await readFeed(request);
	const all = pages.flatMap((p) => p.moments);
	expect(pages[0].moments).toHaveLength(30);
	expect(pages.at(-1)?.next).toBeNull();
	expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
	expect(all.filter((m) => songIds.includes(m.songId)).map((m) => m.songId)).toEqual([...songIds].reverse());
});

test("songs can be read to the end without gaps or repeats", async ({ request }) => {
	for (const sort of ["new", "popular"]) {
		const ids: string[] = [];
		let total = 1;
		while (ids.length < total) {
			const page = (await (await request.get(`/api/songs?sort=${sort}&offset=${ids.length}`)).json()) as { songs: { song: { id: string } }[]; total: number };
			expect(page.songs.length).toBeGreaterThan(0);
			total = page.total;
			ids.push(...page.songs.map((s) => s.song.id));
		}
		expect(new Set(ids).size).toBe(total);
		expect(songIds.every((id) => ids.includes(id))).toBe(true);
	}
	const past = await (await request.get("/api/songs?offset=100000")).json();
	expect(past.songs).toEqual([]);
});

test("rejects a broken position", async ({ request }) => {
	expect((await request.get("/api/moments?before=abc")).status()).toBe(400);
	expect((await request.get("/api/songs?offset=-1")).status()).toBe(400);
	expect((await request.get("/api/songs?offset=x")).status()).toBe(400);
});
