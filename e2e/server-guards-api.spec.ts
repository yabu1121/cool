import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { lineOf } from "../src/worker/client-key";
import { makeUser } from "./login";

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const net = () => Math.floor(Math.random() * 0xffff).toString(16);
const line = `2001:db8:${net()}:${net()}`;
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `${line}::1` } });

const sql = <T = Record<string, unknown>>(command: string) => {
	const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command], { encoding: "utf8" });
	return (JSON.parse(out) as { results: T[] }[])[0].results;
};
const newId = () => String(8_000_000_000 + Math.floor(Math.random() * 999_999_999));
const addSong = (id: string, artist = newId()) =>
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ('${id}', 'e2e guards', '${artist}', 'e2e', 200000, 'aaaaaaaaaaa', 1)`,
	);
const addMoment = (song: string) =>
	sql<{ id: number }>(
		`INSERT INTO moments (song_id, seconds, end_seconds, kind, body, author_name, edit_token, created_at) VALUES ('${song}', 3, 9, 'vocal', '', 'e2e', 'guards-${song}', 900000000) RETURNING id`,
	)[0].id;

test("treats one IPv6 /64 as one line", () => {
	expect(lineOf("203.0.113.7")).toBe("203.0.113.7");
	expect(lineOf("local")).toBe("local");
	expect(lineOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
	expect(lineOf("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
	expect(lineOf("2001:0DB8:0001:0002::9")).toBe("2001:db8:1:2::/64");
	expect(lineOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
	expect(lineOf("::1")).toBe("0:0:0:0::/64");
	expect(lineOf("2001:db8:1:3::1")).not.toBe(lineOf("2001:db8:1:2::1"));
});

test("changing only the lower half of an IPv6 address does not count as another person", async ({ request }) => {
	const song = newId();
	addSong(song);
	const id = addMoment(song);
	const react = (ip: string) =>
		request.post(`/api/moments/${id}/reactions`, { data: { deviceId: randomUUID(), kind: "cool" }, headers: { "CF-Connecting-IP": ip } });
	expect((await react(`${line}::1`)).status()).toBe(200);
	expect((await react(`${line}::2`)).status()).toBe(409);
	for (const last of ["1", "2", "3"]) {
		await request.post(`/api/moments/${id}/report`, { data: { reason: "その他" }, headers: { "CF-Connecting-IP": `${line}::${last}` } });
	}
	expect(sql(`SELECT hidden FROM moments WHERE id = ${id}`)).toEqual([{ hidden: 0 }]);
});

test("a clip restored by the operator stays visible when an earlier reporter reports again", async ({ request }) => {
	const song = newId();
	addSong(song);
	const id = addMoment(song);
	const report = (n: number) =>
		request.post(`/api/moments/${id}/report`, { data: { reason: "その他" }, headers: { "CF-Connecting-IP": `10.44.${parseInt(net(), 16) % 250}.${n}` } });
	const again = { data: { reason: "その他" }, headers: { "CF-Connecting-IP": "10.45.1.1" } };
	await request.post(`/api/moments/${id}/report`, again);
	await report(2);
	await report(3);
	expect(sql(`SELECT hidden FROM moments WHERE id = ${id}`)).toEqual([{ hidden: 1 }]);
	sql(`UPDATE moments SET hidden = 0 WHERE id = ${id}`);
	await request.post(`/api/moments/${id}/report`, again);
	expect(sql(`SELECT hidden FROM moments WHERE id = ${id}`)).toEqual([{ hidden: 0 }]);
});

test("claiming a device keeps the total equal to the reactions that remain", async ({ request }) => {
	const me = makeUser();
	const song = newId();
	addSong(song);
	const id = addMoment(song);
	const deviceId = randomUUID();
	sql(
		`INSERT INTO likes (moment_id, device_id, kind) VALUES (${id}, '${deviceId}', 'cool'), (${id}, '${deviceId}', 'agaru'), (${id}, '${deviceId}', 'toriha'), (${id}, 'user:${me.id}', 'cool'), (${id}, 'user:${me.id}', 'agaru')`,
	);
	sql(`UPDATE moments SET agrees = 5 WHERE id = ${id}`);
	expect((await request.post("/api/me/claim", { headers: me.headers, data: { deviceId } })).status()).toBe(200);
	expect(sql(`SELECT agrees, (SELECT count(*) FROM likes WHERE moment_id = ${id}) AS n FROM moments WHERE id = ${id}`)).toEqual([{ agrees: 3, n: 3 }]);
});

test("deleting a clip also removes its notices", async ({ request }) => {
	const song = newId();
	addSong(song);
	const id = addMoment(song);
	sql(`INSERT INTO notices (recipient, kind, moment_id, title) VALUES ('e2e-guards', 'reaction', ${id}, 'e2e')`);
	expect((await request.delete(`/api/moments/${id}`, { data: { token: `guards-${song}` } })).status()).toBe(200);
	expect(sql(`SELECT id FROM notices WHERE moment_id = ${id}`)).toEqual([]);
});

test("an artist with more than 100 versions of a song can be opened", async ({ request }) => {
	const artist = newId();
	const first = Number(newId());
	const rows = Array.from({ length: 130 }, (_, i) => `('${first + i}', 'e2e same', '${artist}', 'e2e', 200000, 'aaaaaaaaaaa', 1, ${900_000_000 + i})`);
	sql(`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified, created_at) VALUES ${rows.join(",")}`);
	addMoment(String(first + 125));
	const list = await request.get(`/api/artists/${artist}`);
	expect(list.status()).toBe(200);
	expect(((await list.json()) as { songs: unknown[] }).songs).toHaveLength(1);
	const song = await request.get(`/api/songs/${first + 125}`);
	expect(song.status()).toBe(200);
	expect(((await song.json()) as { moments: unknown[] }).moments).toHaveLength(1);
	sql(
		`DELETE FROM moments WHERE song_id = '${first + 125}'; DELETE FROM song_videos WHERE song_id = '${first + 125}'; DELETE FROM songs WHERE artist_id = '${artist}'`,
	);
});
