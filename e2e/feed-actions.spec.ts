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

test("その他から、X と LINE で送れ、報告と投稿者を出さないが選べる", async ({ page }) => {
	await page.goto("/");
	await first(page).getByRole("button", { name: "その他" }).click();
	const menu = page.getByRole("dialog", { name: "切り抜きのその他" });
	await expect(menu).toBeVisible();
	await expect(menu.getByRole("link", { name: "X" })).toHaveAttribute("href", /x\.com\/intent\/post/);
	await expect(menu.getByRole("link", { name: "LINE" })).toHaveAttribute("href", /line\.me/);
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
