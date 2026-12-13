import { expect, test } from "./fixtures";

test("切り抜きのページに共有カードと説明が入る", async ({ page, request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; songId: string; song: { title: string } }[] };
	const m = moments[0];
	const html = await (await request.get(`/c/${m.id}`)).text();
	expect(html).toContain(`<title>${m.song.title}`);
	expect(html).toMatch(new RegExp(`og:image" content="[^"]*/og/c/${m.id}\\.png\\?v=\\d+"`));
	expect(html).toContain('"@type":"CreativeWork"');
	const img = await request.get(`/og/c/${m.id}.png`);
	expect(img.headers()["content-type"]).toBe("image/png");
	expect((await img.body()).length).toBeGreaterThan(20_000);

	const song = await (await request.get(`/songs/${m.songId}`)).text();
	expect(song).toContain('"@type":"MusicRecording"');
	expect(song).toMatch(/og:image" content="[^"]*\/og\/s\/\d+\.png\?v=\d+"/);

	await page.goto(`/c/${m.id}`);
	await expect(page.getByText(m.song.title).first()).toBeVisible();
});

test("共有カードは10枚の柄のどれでも画像になる", async ({ request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number }[] };
	const seen = new Set<number>();
	for (const m of moments) {
		if (seen.has(m.id % 10)) continue;
		seen.add(m.id % 10);
		const img = await request.get(`/og/c/${m.id}.png?v=e2e`);
		expect(img.status(), `柄 ${m.id % 10}`).toBe(200);
		expect(img.headers()["content-type"]).toBe("image/png");
		expect((await img.body()).length).toBeGreaterThan(20_000);
	}
	expect(seen.size).toBe(10);
});

test("届いたリンクはフィードで開き、その切り抜きが先頭に印付きで出る。説明は初めての端末だけ", async ({ page, request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; song: { title: string } }[] };
	// 新着の先頭ではない切り抜きを選ぶ（先頭に来たことが分かるように）
	const m = moments[moments.length - 1];
	await page.goto(`/c/${m.id}`);
	const first = page.locator(".slide").first();
	await expect(first.getByText("届いた切り抜き")).toBeVisible();
	await expect(first.getByText(m.song.title).first()).toBeVisible();
	await expect(first.locator(".arrived-intro")).toBeVisible();
	// 印は先頭の1枚だけ
	await expect(page.locator(".slide-info.arrived")).toHaveCount(1);

	await page.reload();
	await expect(page.locator(".slide").first().getByText("届いた切り抜き")).toBeVisible();
	await expect(page.locator(".arrived-intro")).toHaveCount(0);
});

test("消された切り抜きのリンクでも、いつものフィードが出る", async ({ page }) => {
	await page.goto("/c/999999999");
	await expect(page.locator(".slide").first()).toBeVisible();
	await expect(page.locator(".slide-info.arrived")).toHaveCount(0);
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
