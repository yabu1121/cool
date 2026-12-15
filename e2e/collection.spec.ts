import { expect, test } from "./fixtures";
import { mockMe } from "./collectionData";

test("棚はジャケットを横に並べ、真ん中の1枚の曲名と反応の数を下に出す", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.getByRole("button", { name: "唱 をプレーヤーに乗せる" })).toBeVisible();
	await expect(page.getByText("Ado・反応 4")).toBeVisible();
	await expect(page.getByText("押してプレーヤーに乗せる")).toBeVisible();
	// 月の境目に仕切り札
	await expect(crate.locator(".crate-divider")).toHaveCount(2);
	// 前の「ログイン」と「…」はない
	await expect(page.getByRole("button", { name: "その他" })).toHaveCount(0);
	await expect(page.getByRole("button", { name: /ログイン/ })).toHaveCount(0);
	// となりの1枚を押すと、真ん中に来る
	await crate.getByRole("button", { name: "ライラック を見る" }).click();
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
	await expect(page.getByText("Mrs. GREEN APPLE・反応 1")).toBeVisible();
});

test("PC は ←→ キーで棚をめくる", async ({ page, isMobile }) => {
	test.skip(isMobile, "キーは PC だけ");
	await mockMe(page);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.getByRole("button", { name: "唱 をプレーヤーに乗せる" })).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowRight");
	await expect(crate.getByRole("button", { name: "夜に駆ける をプレーヤーに乗せる" })).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
});

test("切り抜いたに切り替えると、自分の盤に MY CUT の付箋が付く", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("tab", { name: "切り抜いた" }).click();
	await expect(page).toHaveURL(/tab=mine/);
	await expect(page.getByRole("group", { name: "棚" }).getByText("MY CUT")).toHaveCount(3);
	await expect(page.getByText("YOASOBI・反応 6")).toBeVisible();
});

test("まだないときは、空の枠と「フィードへ」。ログインしていなければ上にログインのカード", async ({ page }) => {
	await mockMe(page, { empty: true });
	await page.goto("/me");
	await expect(page.getByText("まだ棚は空っぽです")).toBeVisible();
	await expect(page.getByRole("link", { name: "フィードへ" })).toHaveAttribute("href", "/");
	await expect(page.getByRole("region", { name: "ログイン" })).toBeVisible();
	// 何も乗っていないプレーヤーは、cool のロゴの円盤が回る
	await expect(page.locator(".deck-logo")).toBeVisible();
});

test("ログインしていれば、ログインのカードは出さない", async ({ page }) => {
	await mockMe(page, { empty: true, user: true });
	await page.goto("/me");
	await expect(page.getByText("まだ棚は空っぽです")).toBeVisible();
	await expect(page.getByRole("region", { name: "ログイン" })).toHaveCount(0);
});
