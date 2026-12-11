import { expect, test } from "./fixtures";

const ytVolume = (page: import("@playwright/test").Page) =>
	page.evaluate(() => (window as unknown as { __ytVolume?: number }).__ytVolume);

test("フィードの音量はヘッダーから変えられ、プレーヤーに伝わり、次に開いても残る", async ({ page }) => {
	await page.goto("/");
	const open = page.getByRole("button", { name: "フィードの音量" });
	await expect(open).toBeVisible();
	await open.click();
	await page.getByRole("slider", { name: "音量" }).fill("30");
	await expect.poll(() => ytVolume(page)).toBe(30);
	await page.getByRole("button", { name: "フィードを消音" }).click();
	await expect.poll(() => ytVolume(page)).toBe(0);
	await page.getByRole("button", { name: "フィードの消音を解除" }).click();
	await expect.poll(() => ytVolume(page)).toBe(30);
	await page.reload();
	await page.getByRole("button", { name: "フィードの音量" }).click();
	await expect(page.getByRole("slider", { name: "音量" })).toHaveValue("30");
});

test("動画が音なしで流れているとき、ヘッダーの音量を押すと音が出る", async ({ page }) => {
	await page.addInitScript(() => {
		(window as unknown as { __forceMuted?: boolean }).__forceMuted = true;
	});
	await page.goto("/");
	await expect(page.getByRole("button", { name: "タップで音を出す" })).toBeVisible();
	await page.getByRole("button", { name: "フィードの音量" }).click();
	await expect(page.getByRole("button", { name: "タップで音を出す" })).toBeHidden();
});
