import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures";
import { makeUser } from "./login";

// 書き込みの回数の上限にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.33.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const sql = (command: string) => {
	const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command], { encoding: "utf8" });
	return (JSON.parse(out) as { results: Record<string, unknown>[] }[])[0].results;
};

const clip = { seconds: 3, endSeconds: 9, kind: "vocal" };

const newSongId = () => String(8_000_000_000 + Math.floor(Math.random() * 999_999_999));

test("accepts a video that was saved under another version of the same song", async ({ request }) => {
	const [main, live] = [newSongId(), newSongId()];
	const artist = newSongId();
	const video = randomUUID().replace(/-/g, "").slice(0, 11);
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ('${main}', 'e2e song', '${artist}', 'e2e', 200000, 'aaaaaaaaaaa', 1), ('${live}', 'e2e song (Live)', '${artist}', 'e2e', 200000, 'bbbbbbbbbbb', 1); INSERT INTO song_videos (song_id, youtube_id, title, seconds, kind) VALUES ('${live}', '${video}', 'e2e song live', 240, 'live');`,
	);
	expect((await request.post(`/api/songs/${main}/moments`, { data: { ...clip, youtubeId: "ccccccccccc" } })).status()).toBe(400);
	expect((await request.post(`/api/songs/${main}/moments`, { data: { ...clip, youtubeId: video } })).status()).toBe(201);
	// 曲を開き直したときも選べるように、まとめ先の曲にも付いている
	expect(sql(`SELECT song_id FROM song_videos WHERE youtube_id = '${video}' ORDER BY song_id`)).toHaveLength(2);
});

test("keeps clips private while the account is waiting to be deleted", async ({ request }) => {
	const me = makeUser();
	const song = newSongId();
	const deviceId = `e2e-${randomUUID()}`;
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ('${song}', 'e2e pending', '${newSongId()}', 'e2e', 200000, 'aaaaaaaaaaa', 1);`,
	);
	const posted = await request.post(`/api/songs/${song}/moments`, { data: { ...clip, deviceId } });
	const { id } = (await posted.json()).moment;
	sql(`INSERT INTO pending_deletions (user_id, purge_at) VALUES ('${me.id}', ${Math.floor(Date.now() / 1000) + 86400});`);

	expect((await request.post("/api/me/claim", { headers: me.headers, data: { deviceId } })).status()).toBe(200);
	expect(sql(`SELECT deleting FROM moments WHERE id = ${id}`)).toEqual([{ deleting: 1 }]);
	expect((await request.post(`/api/songs/${song}/moments`, { headers: me.headers, data: { ...clip, deviceId } })).status()).toBe(409);

	expect((await request.post("/api/me/delete/cancel", { headers: me.headers })).status()).toBe(200);
	expect(sql(`SELECT deleting FROM moments WHERE id = ${id}`)).toEqual([{ deleting: 0 }]);
	expect((await request.post(`/api/songs/${song}/moments`, { headers: me.headers, data: { ...clip, deviceId } })).status()).toBe(201);
});
