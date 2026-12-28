import { expect, test } from "./fixtures";

test("切り抜きのページに共有カードと説明が入る", async ({ page, request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; songId: string; song: { title: string } }[] };
	const m = moments[0];
	const html = await (await request.get(`/c/${m.id}`)).text();
	expect(html).toContain(`<title>${m.song.title}`);
	expect(html).toMatch(new RegExp(`og:image" content="[^"]*/og/c/${m.id}\\.png\\?v=\\d+"`));
	expect(html).toContain('"@type":"CreativeWork"');
	// JavaScript を動かさない検索のロボットにも、曲名と曲のページへのリンクが読める
	expect(html).toMatch(new RegExp(`<noscript><h1>[^<]*${m.song.title}`));
	expect(html).toContain(`<a href="/songs/${m.songId}">`);
	const img = await request.get(`/og/c/${m.id}.png`);
	expect(img.headers()["content-type"]).toBe("image/png");
	expect((await img.body()).length).toBeGreaterThan(20_000);

	const song = await (await request.get(`/songs/${m.songId}`)).text();
	expect(song).toContain('"@type":"MusicRecording"');
	expect(song).toMatch(/og:image" content="[^"]*\/og\/s\/\d+\.png\?v=\d+"/);
	// 曲のページの本文に、その曲の切り抜きへのリンクが並ぶ
	expect(song).toContain(`<a href="/c/${m.id}">`);

	await page.goto(`/c/${m.id}`);
	await expect(page.getByText(m.song.title).first()).toBeVisible();
});

test("切り抜きの共有カードは、どの柄でも画像になる", async ({ request }) => {
	// 柄は切り抜きの番号を5で割った余りで決まる。DB にある切り抜きを全部開く（見本のデータが入っていれば5枚とも通る）
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number }[] };
	expect(moments.length).toBeGreaterThan(0);
	for (const m of moments) {
		const img = await request.get(`/og/c/${m.id}.png?v=e2e`);
		expect(img.status(), `切り抜き ${m.id}（柄 ${m.id % 5}）`).toBe(200);
		expect(img.headers()["content-type"]).toBe("image/png");
		expect((await img.body()).length).toBeGreaterThan(20_000);
	}
});

test("the card design can be chosen in the shared link", async ({ request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number }[] };
	const id = moments[0].id;
	const html = async (query: string) => (await request.get(`/c/${id}${query}`)).text();
	const image = async (query: string) => {
		const res = await request.get(`/og/c/${id}.png${query}`);
		expect(res.status()).toBe(200);
		return (await res.body()).toString("base64");
	};

	const chosen = await html("?card=wave");
	expect(chosen).toMatch(new RegExp(`og:image" content="[^"]*/og/c/${id}\\.png\\?v=\\d+&(amp;)?card=wave"`));
	expect(chosen).toMatch(new RegExp(`og:url" content="[^"]*/c/${id}\\?card=wave"`));
	// 検索のロボットに見せる正規の URL は、柄によらず1つ
	expect(chosen).toMatch(new RegExp(`rel="canonical" href="[^"]*/c/${id}"`));

	// 5枚とも違う絵になる
	const cards = ["record", "wave", "cassette", "dial", "headphones"];
	const images: string[] = [];
	for (const card of cards) images.push(await image(`?v=e2e&card=${card}`));
	expect(new Set(images).size).toBe(cards.length);

	// 知らない名前は、指定がないのと同じになる
	expect(await html("?card=unknown")).not.toContain("card=unknown");
	expect(await image("?v=e2e&card=unknown")).toBe(await image("?v=e2e"));
});

test("a deleted clip stops serving its card even after the card was stored", async ({ request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { songId: string; youtubeId: string }[] };
	const { songId, youtubeId } = moments[0];
	const posted = await request.post(`/api/songs/${songId}/moments`, {
		data: { seconds: 11, endSeconds: 19, kind: "bass", body: "", youtubeId, deviceId: crypto.randomUUID() },
	});
	expect(posted.status()).toBe(201);
	const { moment, editToken } = (await posted.json()) as { moment: { id: number }; editToken: string };

	const first = await request.get(`/og/c/${moment.id}.png`);
	expect(first.status()).toBe(200);
	const again = await request.get(`/og/c/${moment.id}.png`);
	expect((await again.body()).equals(await first.body())).toBe(true);

	expect((await request.delete(`/api/moments/${moment.id}`, { data: { token: editToken } })).status()).toBe(200);
	expect((await request.get(`/og/c/${moment.id}.png`)).status()).toBe(404);
});

test("届いたリンクはフィードで開き、その切り抜きが先頭に印付きで出る", async ({ page, request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; song: { title: string } }[] };
	// 新着の先頭ではない切り抜きを選ぶ（先頭に来たことが分かるように）
	const m = moments[moments.length - 1];
	await page.goto(`/c/${m.id}`);
	const first = page.locator(".slide").first();
	await expect(first.getByText("届いた切り抜き")).toBeVisible();
	await expect(first.getByText(m.song.title).first()).toBeVisible();
	// 印は先頭の1枚だけ
	await expect(page.locator(".slide-info.arrived")).toHaveCount(1);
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
	const robots = await (await request.get("/robots.txt")).text();
	expect(robots).toContain("Sitemap:");
	// 曲のページを描くのに要る API は、検索のロボットにも読ませる
	expect(robots).toContain("Allow: /api/songs");
	expect(await (await request.get("/llms.txt")).text()).toContain("# cool");
	const manifest = await (await request.get("/manifest.webmanifest")).json();
	expect(manifest.icons.length).toBe(3);
});

test("shared links tell iPhone which app and clip to open", async ({ request }) => {
	const aasa = await request.get("/.well-known/apple-app-site-association");
	expect(aasa.status()).toBe(200);
	const { applinks } = JSON.parse(await aasa.text()) as { applinks: { details: { appIDs: string[]; components: { "/": string }[] }[] } };
	expect(applinks.details[0].appIDs).toEqual(["RXR97CY9GS.net.y4bu.cool"]);
	expect(applinks.details[0].components.map((c) => c["/"])).toContain("/c/*");

	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { id: number; songId: string }[] };
	const m = moments[0];
	expect(await (await request.get(`/c/${m.id}`)).text()).toContain(`app-argument=cool://c/${m.id}?from=link`);
	expect(await (await request.get(`/songs/${m.songId}`)).text()).toContain(`app-argument=cool://songs/${m.songId}?from=link`);
});
