import { expect, test } from "./fixtures";

// 曲名・動画の違う2つの切り抜き
const clips = [1, 2].map((n) => ({
	id: 9200 + n,
	songId: `heard-${n}`,
	seconds: 10,
	endSeconds: 40,
	youtubeId: `heardvid${n}`,
	kind: "intro",
	body: "",
	likes: 0,
	authorKey: null,
	createdAt: new Date().toISOString(),
	reactions: {},
	song: {
		id: `heard-${n}`,
		title: `聴いた曲${n}`,
		artistId: "a",
		artistName: "テスト",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200_000,
		youtubeId: `heardvid${n}`,
	},
}));

const openPost = (page: import("@playwright/test").Page) => page.locator('a[href="/post"]:visible').first().click();

test("songs heard in the feed can be picked without searching", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: clips } }));
	await page.goto("/");
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await page.waitForTimeout(2300);
	await openPost(page);
	const heard = page.getByRole("region", { name: "さっき聴いた曲" });
	await expect(heard.getByRole("link")).toHaveCount(1);
	// 聴いていた動画のまま開くので、動画を選び直さない
	await expect(heard.getByRole("link", { name: "聴いた曲1" })).toHaveAttribute("href", "/songs/heard-1/cut?v=heardvid1");
	// 打ち始めたら、検索の結果だけにする
	await page.getByPlaceholder("曲名か YouTube のリンク").fill("a");
	await expect(heard).toHaveCount(0);
	// お返しで来たときは出さない
	await page.goto("/post?reply=1");
	await expect(page.getByRole("heading", { name: "お返しに1曲送る" })).toBeVisible();
	await expect(heard).toHaveCount(0);
});

test("songs flicked past are not listed as heard", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: clips } }));
	await page.goto("/");
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await openPost(page);
	await expect(page.getByRole("heading", { name: "どの曲を切り抜く？" })).toBeVisible();
	await page.waitForTimeout(2300);
	expect(await page.evaluate(() => sessionStorage.getItem("cool:heard"))).toBeNull();
	await expect(page.getByRole("region", { name: "さっき聴いた曲" })).toHaveCount(0);
});
