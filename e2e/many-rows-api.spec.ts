import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { chunksForD1 } from "../src/worker/db/chunks";

// D1 が1回に受け取れる値の数（100個）を超える件数でも、読み書きできるか
// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.33.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

const sql = <T>(command: string) =>
	(
		JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command], { encoding: "utf8" })) as {
			results: T[];
		}[]
	)[0].results;

const MOMENTS = 120;
const NOTICES = 60;
const song = String(8_000_000_000 + Math.floor(Math.random() * 900_000_000));

test.beforeAll(() => {
	const rows = Array.from({ length: MOMENTS }, (_, i) => `('${song}', ${i}, ${i + 5}, 'vocal', '', 'e2e', 'e2e-many', ${900_000_000 + i})`);
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ('${song}', 'e2e many', '${song}', 'e2e', 200000, 'aaaaaaaaaaa', 1)`,
	);
	sql(`INSERT INTO song_videos (song_id, youtube_id, title, channel, kind) VALUES ('${song}', 'aaaaaaaaaaa', 'e2e many', 'e2e', 'official')`);
	sql(`INSERT INTO moments (song_id, seconds, end_seconds, kind, body, author_name, edit_token, created_at) VALUES ${rows.join(",")}`);
});

test.afterAll(() => {
	sql(
		`DELETE FROM notice_reads WHERE notice_id IN (SELECT id FROM notices WHERE title = 'e2e-many-${song}'); DELETE FROM notices WHERE title = 'e2e-many-${song}'; DELETE FROM moments WHERE song_id = '${song}'; DELETE FROM song_videos WHERE song_id = '${song}'; DELETE FROM songs WHERE id = '${song}';`,
	);
});

test("rows are split so that each query stays within 100 values", () => {
	// 有名な曲で見つかる動画の数（15本以上）で、1本に値を7個使う
	const parts = chunksForD1(
		Array.from({ length: 20 }, (_, i) => i),
		7,
	);
	expect(parts.map((p) => p.length)).toEqual([14, 6]);
	expect(parts.flat()).toHaveLength(20);
	expect(chunksForD1(Array.from({ length: 67 }), 3, 1).map((p) => p.length)).toEqual([33, 33, 1]);
	expect(chunksForD1([], 7)).toEqual([]);
});

test("a song with more than 100 clips can be opened", async ({ request }) => {
	const res = await request.get(`/api/songs/${song}`);
	expect(res.status()).toBe(200);
	const body = (await res.json()) as { moments: { seconds: number }[] };
	expect(body.moments.filter((m) => m.seconds < MOMENTS)).toHaveLength(MOMENTS);
});

test("many notices can be marked as read at once", async ({ request }) => {
	const deviceId = randomUUID();
	const posted = await request.post(`/api/songs/${song}/moments`, { data: { seconds: 150, endSeconds: 160, kind: "vocal", deviceId } });
	expect(posted.ok()).toBe(true);
	const [{ key }] = sql<{ key: string }>(`SELECT author_key AS key FROM moments WHERE song_id = '${song}' AND seconds = 150`);
	const rows = Array.from({ length: NOTICES }, () => `('${key}', 'reaction', 'e2e-many-${song}')`);
	sql(`INSERT INTO notices (recipient, kind, title) VALUES ${rows.join(",")}`);
	const read = await request.post("/api/notices/read", { data: { deviceId } });
	expect(read.status()).toBe(200);
	expect(((await read.json()) as { unread: number }).unread).toBe(0);
});
