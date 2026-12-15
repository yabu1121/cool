import { expect, test } from "./fixtures";
import { mockMe, mockShelves } from "./collectionData";

const LILAC = "1739088799"; // ライラック

test("プレーヤーの見せ方の棚でも、自分の棚は棚の名前の黄色い札で区切る", async ({ page }) => {
	await mockMe(page, { user: true });
	await mockShelves(page, [{ name: "ドライブ用", songIds: [LILAC] }]);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.locator(".crate-divider.shelf")).toHaveText("ドライブ用");
	// 自分の棚の盤が先に並ぶ
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
});
