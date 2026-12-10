import { expect, test } from "./fixtures";

test("フィードの音量を変えると、プレーヤーに伝わり、次に開いても残る", async ({ page }) => {
	await page.goto("/");
	const slider = page.getByRole("slider", { name: "音量" }).first();
	await expect(slider).toBeVisible();
	await slider.fill("30");
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytVolume?: number }).__ytVolume)).toBe(30);
	await page.getByRole("button", { name: "消音" }).first().click();
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytVolume?: number }).__ytVolume)).toBe(0);
	await page.getByRole("button", { name: "音を出す" }).first().click();
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytVolume?: number }).__ytVolume)).toBe(30);
	await page.reload();
	await expect(page.getByRole("slider", { name: "音量" }).first()).toHaveValue("30");
});
