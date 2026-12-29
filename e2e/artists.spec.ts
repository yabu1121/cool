import { expect, test } from "./fixtures";

test("アーティストの曲の API は、cool で切り抜かれた曲を本数つきで返す", { tag: "@once" }, async ({ request }) => {
	const res = await request.get("/api/artists/1250709916");
	expect(res.ok()).toBe(true);
	const body = (await res.json()) as { artist: { name: string }; songs: { song: { id: string }; total: number }[] };
	expect(body.artist.name).toBe("ヨルシカ");
	expect(body.songs[0].song.id).toBe("1648876333");
	expect(body.songs[0].total).toBeGreaterThan(0);
	expect((await request.get("/api/artists/abc")).status()).toBe(404);
});
