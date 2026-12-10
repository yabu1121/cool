import { expect, test } from "./fixtures";

test("切り抜きのページに共有カードと説明が入る", async ({ page, request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; songId: string; song: { title: string } }[] };
	const m = moments[0];
	const html = await (await request.get(`/c/${m.id}`)).text();
	expect(html).toContain(`<title>${m.song.title}`);
	expect(html).toMatch(new RegExp(`og:image" content="[^"]*/og/c/${m.id}\\.png"`));
	expect(html).toContain('"@type":"CreativeWork"');
	const img = await request.get(`/og/c/${m.id}.png`);
	expect(img.headers()["content-type"]).toBe("image/png");
	expect((await img.body()).length).toBeGreaterThan(20_000);

	const song = await (await request.get(`/songs/${m.songId}`)).text();
	expect(song).toContain('"@type":"MusicRecording"');
	expect(song).toMatch(/og:image" content="[^"]*\/og\/s\/\d+\.png"/);

	await page.goto(`/c/${m.id}`);
	await expect(page.getByText(m.song.title).first()).toBeVisible();
});

test("ないページは 404、サイトマップと robots と llms.txt がある", async ({ request }) => {
	expect((await request.get("/c/999999999")).status()).toBe(404);
	const map = await (await request.get("/sitemap.xml")).text();
	expect(map).toContain("<urlset");
	expect(map).toMatch(/\/c\/\d+<\/loc>/);
	expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap:");
	expect(await (await request.get("/llms.txt")).text()).toContain("# cool");
	const manifest = await (await request.get("/manifest.webmanifest")).json();
	expect(manifest.icons.length).toBe(3);
});
