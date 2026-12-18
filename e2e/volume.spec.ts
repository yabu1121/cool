import { expect, test } from "./fixtures";

const ytVolume = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __ytVolume?: number }).__ytVolume);
const ytMuted = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __ytPlayer?: { muted: boolean } }).__ytPlayer?.muted);

// 音量ボタンは各切り抜きの操作の行にある。今の1枚（先頭）のものを使う
const volumeButton = (page: import("@playwright/test").Page) => page.locator('.slide[data-index="0"]').getByRole("button", { name: "フィードの音量" });

test("フィードの音量は操作の行の小窓から変えられ、プレーヤーに伝わり、次に開いても残る", async ({ page }) => {
	await page.goto("/");
	const open = volumeButton(page);
	await expect(open).toBeVisible();
	await open.click();
	await page.getByRole("slider", { name: "音量" }).fill("30");
	await expect.poll(() => ytVolume(page)).toBe(30);
	await page.getByRole("button", { name: "フィードを消音" }).click();
	await expect.poll(() => ytVolume(page)).toBe(0);
	await page.getByRole("button", { name: "フィードの消音を解除" }).click();
	await expect.poll(() => ytVolume(page)).toBe(30);
	await page.reload();
	await volumeButton(page).click();
	await expect(page.getByRole("slider", { name: "音量" })).toHaveValue("30");
});

test("動画が音なしで流れているあいだは音量ボタンが黒く、押すと音が出る。埋め込みの上には何も重ねない", async ({ page }) => {
	await page.goto("/");
	// 開発中は音を消して始める
	const button = volumeButton(page);
	await expect(button).toHaveAttribute("data-muted", "true");
	await expect(page.getByRole("button", { name: "タップで音を出す" })).toHaveCount(0);
	await button.click();
	await expect.poll(() => ytMuted(page)).toBe(false);
	await expect(button).toHaveAttribute("data-muted", "false");
});
