import { expect, test } from "./fixtures";

const first = (page: import("@playwright/test").Page) => page.locator('.slide[data-index="0"]');
// 3つの切り抜き（DB に切り抜きが1つしかないとき（CI）も、次へ・前へを確かめられるように）
const three = [1, 2, 3].map((n) => ({
	id: 9100 + n,
	songId: `song-${n}`,
	seconds: 10,
	endSeconds: 30,
	youtubeId: `vid${n}`,
	kind: "intro",
	body: "",
	likes: 0,
	authorKey: null,
	createdAt: new Date().toISOString(),
	reactions: {},
	song: {
		id: `song-${n}`,
		title: `テスト曲${n}`,
		artistId: "a",
		artistName: "テスト",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200_000,
		youtubeId: `vid${n}`,
	},
}));

// 一言の上限（200文字）
const long = "サビに入る前の一瞬だけ音が止まる。".repeat(12).slice(0, 200);

const playerTime = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t);

test("進みの行は区間の中の位置を出し、押すとその位置へ動く", async ({ page }) => {
	await page.goto("/");
	const bar = first(page).getByRole("slider", { name: "区間の中の再生位置" });
	await expect(bar).toBeVisible();
	const min = Number(await bar.getAttribute("aria-valuemin"));
	const max = Number(await bar.getAttribute("aria-valuemax"));
	// プレーヤーが流れ始めてから押す
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer?: { state: number } }).__ytPlayer?.state)).toBe(1);
	const box = (await bar.boundingBox())!;
	await page.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2);
	await expect.poll(() => playerTime(page)).toBeGreaterThanOrEqual(min + (max - min) * 0.7);
	expect(await playerTime(page)).toBeLessThanOrEqual(max + 0.5);
});

test("リアクションの札を押すと色が付き、数が1つ増える", async ({ page }) => {
	// 同じ IP からの2つめの端末の反応は数えない決まりがあるので、テストごとに別の IP として送る
	await page.setExtraHTTPHeaders({ "CF-Connecting-IP": `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
	await page.goto("/");
	const card = first(page).getByRole("button", { name: /^カッケー！ \d+$/ });
	const before = Number((await card.getAttribute("aria-label"))!.split(" ")[1]);
	await card.click();
	await expect(card).toHaveAttribute("aria-pressed", "true");
	// ほかのテストで付いた分が裏で読み直されて混ざることがあるので、少なくとも1つ増えたことを見る
	await expect.poll(async () => Number((await card.getAttribute("aria-label"))!.split(" ")[1])).toBeGreaterThanOrEqual(before + 1);
});

test("その他から、曲のページと、報告が選べる", async ({ page }) => {
	await page.goto("/");
	await first(page).getByRole("button", { name: "その他" }).click();
	const menu = page.getByRole("dialog", { name: "切り抜きのその他" });
	await expect(menu).toBeVisible();
	await expect(menu.getByRole("link", { name: "曲のページを見る" })).toBeVisible();
	await menu.getByRole("button", { name: /報告する/ }).click();
	await expect(menu.getByRole("group", { name: "報告の理由" })).toBeVisible();
});

test("今週の人気は、進みの行の左に順位が出る", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("tab", { name: "今週の人気" }).click();
	await expect(first(page).getByText(/今週\s*1\s*位/)).toBeVisible();
});

test("PC は ↓キーで次へ、↑キーで前へ。このあとの一覧から選んでも進む", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop", "PC だけ");
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: three } }));
	await page.goto("/");
	await expect(first(page)).toBeVisible();
	await page.keyboard.press("ArrowDown");
	await expect(page.locator('.slide[data-index="1"]')).toBeInViewport({ ratio: 0.6 });
	await page.keyboard.press("ArrowUp");
	await expect(first(page)).toBeInViewport({ ratio: 0.6 });
	await first(page).locator(".fd-next button").nth(1).click();
	await expect(page.locator('.slide[data-index="2"]')).toBeInViewport({ ratio: 0.6 });
});

test("進みの行のつまみは、位置が届くあいだも毎フレームなめらかに動き、押すとすぐその位置へ合う", async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: three } }));
	await page.goto("/");
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer?: { state: number } }).__ytPlayer?.state)).toBe(1);
	const knob = first(page).locator(".fd-bar-knob");
	const seen = await knob.evaluate(async (el) => {
		const out: string[] = [];
		for (let i = 0; i < 10; i++) {
			await new Promise((r) => setTimeout(r, 50));
			out.push((el as HTMLElement).style.left);
		}
		return out;
	});
	expect(new Set(seen).size).toBeGreaterThanOrEqual(7);
	// 押したところへは、なめらかにせずその場で合わせる（区間 10〜30 秒の 75% のところ）
	const bar = first(page).getByRole("slider", { name: "区間の中の再生位置" });
	const box = (await bar.boundingBox())!;
	await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
	await expect.poll(async () => parseFloat(await knob.evaluate((el) => (el as HTMLElement).style.left)), { timeout: 400 }).toBeGreaterThanOrEqual(73);
	expect(parseFloat(await knob.evaluate((el) => (el as HTMLElement).style.left))).toBeLessThanOrEqual(82);
});

test("send to a friend offers LINE first with a plain message", async ({ page }, info) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: three } }));
	await page.goto("/");
	await first(page).getByRole("button", { name: "友だちに送る" }).click();
	const sheet = page.getByRole("dialog", { name: "友だちに送る" });
	await expect(sheet.getByText("ここ聴いて！「テスト曲1」0:10")).toBeVisible();
	const line = new URL((await sheet.getByRole("link", { name: "LINE で送る" }).getAttribute("href"))!);
	const message = line.searchParams.get("text")!;
	expect(message).toContain("ここ聴いて！「テスト曲1」0:10");
	expect(message).not.toContain("#");
	// LINE の中のブラウザではなく、いつものブラウザ（かアプリ）で開かせる
	expect(info.project.name === "phone" ? message : line.searchParams.get("url")).toContain("/c/9101?openExternalBrowser=1");
	await expect(sheet.getByRole("link", { name: "X" })).toHaveAttribute("href", /x\.com\/intent\/post/);
	await page.keyboard.press("Escape");
	await expect(sheet).toHaveCount(0);
});

test("a received clip offers a song in return after it ends and does not move on", async ({ page }) => {
	const clip = { ...three[2], endSeconds: 12, song: { ...three[2].song, storeUrl: "https://music.apple.com/jp/album/1" } };
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: three } }));
	await page.route("**/api/moments/9103", (r) => r.fulfill({ json: { moment: clip, song: clip.song } }));
	await page.route("**/api/songs/song-3", (r) => r.fulfill({ json: { song: clip.song, moments: [clip], videos: [] } }));
	await page.goto("/");
	await page.evaluate(() => {
		history.pushState(null, "", "/c/9103?openExternalBrowser=1");
		dispatchEvent(new PopStateEvent("popstate"));
	});
	const slide = first(page);
	await expect(slide.getByText("届いた切り抜き")).toBeVisible();
	await expect(slide.getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(slide.getByRole("link", { name: "お返しに1曲送る" })).toBeVisible();
	await expect(slide).toBeInViewport({ ratio: 0.6 });
	await expect(slide.getByRole("link", { name: "この曲を最初から聴く" })).toHaveAttribute("href", "/songs/song-3?t=0&e=200&v=vid3");
	await expect(slide.getByRole("link", { name: "Apple Music" })).toHaveAttribute("href", "https://music.apple.com/jp/album/1");
	await expect(slide.getByRole("link", { name: "Spotify" })).toBeVisible();
	await expect(slide.getByRole("link", { name: "YouTube Music" })).toBeVisible();
	// 反応を付けたい人は、いつもの札に戻せる
	await slide.getByRole("button", { name: "この切り抜きに反応する" }).click();
	await expect(slide.getByRole("button", { name: /^カッケー！/ })).toBeVisible();
	await slide.getByRole("button", { name: "友だちに送る" }).click();
	await expect(page.getByRole("dialog", { name: "友だちに送る" })).toBeVisible();
});

for (const height of [553, 600, 664, 740]) {
	test(`the send button stays above the bottom menu on a ${height}px tall phone`, async ({ page }, info) => {
		test.skip(info.project.name !== "phone", "スマホだけ");
		await page.setViewportSize({ width: 375, height });
		const clip = { ...three[0], endSeconds: 14, body: long };
		await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: [clip, three[1]] } }));
		await page.route("**/api/moments/9101", (r) => r.fulfill({ json: { moment: clip, song: clip.song } }));
		await page.route("**/api/songs/song-1", (r) => r.fulfill({ json: { song: clip.song, moments: [clip], videos: [] } }));
		for (const path of ["/", "/c/9101"]) {
			await page.goto("/");
			await page.evaluate((to) => {
				history.pushState(null, "", to);
				dispatchEvent(new PopStateEvent("popstate"));
			}, path);
			if (path !== "/") await expect(page.locator(".slide-info.arrived")).toBeVisible();
			const send = (await first(page).getByRole("button", { name: "友だちに送る" }).boundingBox())!;
			const nav = (await page.locator(".bottomnav").boundingBox())!;
			expect(send.y + send.height, path).toBeLessThanOrEqual(nav.y);
			// 上の段（ロゴとタブ）にも動画が重ならない
			const head = (await page.locator(".fd-tabs").boundingBox())!;
			expect((await first(page).locator(".video").boundingBox())!.y, path).toBeGreaterThanOrEqual(head.y + head.height);
		}
		// 届いた切り抜きを聴き終わったあとのボタンも、いちばん下まで押せる
		const react = first(page).getByRole("button", { name: "この切り抜きに反応する" });
		await expect(react).toBeVisible();
		const box = (await react.boundingBox())!;
		expect(box.y + box.height).toBeLessThanOrEqual((await page.locator(".bottomnav").boundingBox())!.y);
		await react.click();
		await expect(react).toHaveCount(0);
	});
}

test("a long note is cut to fit and opens in full, a short one has nothing to open", async ({ page }) => {
	const clips = [
		{ ...three[0], endSeconds: 13, body: long },
		{ ...three[1], body: "いい曲すぎる" },
	];
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: clips } }));
	await page.goto("/");
	await first(page).getByRole("button", { name: "一言の続きを読む" }).click();
	const sheet = page.getByRole("dialog", { name: "一言" });
	await expect(sheet.getByText(long)).toBeVisible();
	// 読んでいる間に区間が終わっても、次の切り抜きへ進まない
	await page.waitForTimeout(5000);
	await expect(sheet).toBeVisible();
	await expect(first(page)).toBeInViewport({ ratio: 0.6 });
	await page.keyboard.press("Escape");
	await expect(sheet).toHaveCount(0);
	const second = page.locator('.slide[data-index="1"]');
	await expect(second.getByText("いい曲すぎる")).toBeAttached();
	await expect(second.getByRole("button", { name: "一言の続きを読む" })).toHaveCount(0);
});

for (const [width, height] of [
	[1000, 700],
	[1280, 720],
	[1440, 900],
	[1920, 1080],
]) {
	test(`a long note fits in the card on a ${width}x${height} screen`, async ({ page }, info) => {
		test.skip(info.project.name === "phone", "PC だけ");
		await page.setViewportSize({ width, height });
		await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: [{ ...three[0], body: long }, three[1]] } }));
		await page.goto("/");
		const card = (await first(page).locator(".fd-card").boundingBox())!;
		const range = (await first(page).locator(".fd-range").boundingBox())!;
		const note = (await first(page).locator(".slide-body").boundingBox())!;
		expect(range.y).toBeGreaterThanOrEqual(card.y);
		expect(note.y + note.height).toBeLessThanOrEqual(card.y + card.height);
	});
}

test("cutting from the feed opens the song where the listener was", async ({ page }) => {
	await page.route("**/api/songs/song-1", (r) => r.fulfill({ json: { song: three[0].song, videos: [], moments: [], ownIds: [] } }));
	await page.route(/\/api\/moments(\?|$)/, (r) => r.fulfill({ json: { moments: three, next: null } }));
	await page.goto("/");
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer?: { state: number } }).__ytPlayer?.state)).toBe(1);
	await page.evaluate(() => {
		(window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t = 22;
	});
	const bar = first(page).getByRole("slider", { name: "区間の中の再生位置" });
	await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(22);
	await first(page).getByRole("link", { name: "この曲で切り抜く" }).click();
	await expect(page).toHaveURL(/\/songs\/song-1\/cut\?t=2[2-5]&v=vid1/);
	await expect(page.getByRole("button", { name: "今のとこ！" })).toBeVisible();
	expect(await playerTime(page)).toBeGreaterThanOrEqual(22);
	// 区間はくり返さず、そのまま続きが流れる
	await expect(page.getByText("をくり返し中")).toHaveCount(0);
});
