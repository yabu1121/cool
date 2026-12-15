import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { mockMe, mockShelves } from "./collectionData";

const LILAC = "1739088799"; // ライラック

const openShelfView = async (page: Page) => {
	await page.goto("/me?view=shelf");
	await expect(page.getByRole("region", { name: "自分の棚" })).toBeVisible();
};

test("ログインしていないときは、自分の棚の代わりにログインの案内を出す", async ({ page }) => {
	await mockMe(page);
	await openShelfView(page);
	await expect(page.getByText("ログインすると、自分の棚を作れます")).toBeVisible();
	await expect(page.getByRole("button", { name: "棚を作る" })).toHaveCount(0);
});

test("「＋ 棚を作る」で名前を付けた棚を足せる", async ({ page }) => {
	await mockMe(page, { user: true });
	const api = await mockShelves(page);
	await openShelfView(page);
	await page.getByRole("button", { name: "棚を作る" }).click();
	await page.getByRole("textbox", { name: "新しい棚の名前" }).fill("ドライブ用");
	await page.getByRole("button", { name: "作る" }).click();
	const shelf = page.getByRole("region", { name: "ドライブ用" });
	await expect(shelf).toBeVisible();
	await expect(shelf.getByText("0枚")).toBeVisible();
	expect(api.shelves.map((s) => s.name)).toEqual(["ドライブ用"]);
});

test("プレーヤーの見せ方の棚でも、自分の棚は棚の名前の黄色い札で区切る", async ({ page }) => {
	await mockMe(page, { user: true });
	await mockShelves(page, [{ name: "ドライブ用", songIds: [LILAC] }]);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.locator(".crate-divider.shelf")).toHaveText("ドライブ用");
	// 自分の棚の盤が先に並ぶ
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
});
