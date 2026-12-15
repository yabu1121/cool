import { expect, test } from "./fixtures";

const openSong = async (page: import("@playwright/test").Page) => {
	await page.goto("/songs/1648876333");
	const time = page.getByRole("textbox", { name: "時間" });
	await expect(time.or(page.getByRole("region", { name: "動画を選ぶ" }))).toBeVisible();
	if (!(await time.isVisible())) await page.locator(".video-list .result").first().click();
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
};

const playerTime = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t);

test("5秒戻る・進むで、再生位置が5秒動く", async ({ page }) => {
	await openSong(page);
	// 30秒のあたりに送ってから比べる（0秒では戻れないため）
	await page.evaluate(() => {
		(window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t = 30;
	});
	await page.getByRole("button", { name: "一時停止" }).click();
	await page.getByRole("button", { name: "5秒進む" }).click();
	expect(await playerTime(page)).toBeCloseTo(35, 0);
	await page.getByRole("button", { name: "5秒戻る" }).click();
	await page.getByRole("button", { name: "5秒戻る" }).click();
	expect(await playerTime(page)).toBeCloseTo(25, 0);
});

test("「ここから」を押したあとも、5秒戻るで始まりより前には戻らない", async ({ page }) => {
	await openSong(page);
	await page.evaluate(() => {
		(window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t = 40;
	});
	await page.getByRole("button", { name: "ここから" }).click();
	await page.getByRole("button", { name: "5秒戻る" }).click();
	// 始まりは「ここから」の1秒前（39秒）。そこより前へは行かない
	expect(await playerTime(page)).toBeGreaterThanOrEqual(39);
});

test("スマホは、この曲の切り抜きを上のボタンからシートで出し、押すとその区間を流して閉じる", async ({ page }, info) => {
	test.skip(info.project.name !== "phone", "スマホだけ");
	await openSong(page);
	// 下のメニューは出さず、切り抜く操作のパネルを画面の下に置く
	await expect(page.locator(".bottomnav")).toHaveCount(0);
	await page.getByRole("button", { name: /この曲の切り抜き/ }).click();
	const sheet = page.getByRole("dialog", { name: "この曲の切り抜き" });
	await expect(sheet).toBeVisible();
	await sheet
		.getByRole("button", { name: /から再生/ })
		.first()
		.click();
	await expect(sheet).toHaveCount(0);
	await expect(page.getByText(/をくり返し中/)).toBeVisible();
});

test("スマホの「…」から、Apple Music と曲を送るが選べる", async ({ page }, info) => {
	test.skip(info.project.name !== "phone", "スマホだけ");
	await openSong(page);
	await page.getByRole("button", { name: "曲のメニュー" }).click();
	await expect(page.getByRole("menuitem", { name: "Apple Music で聴く" })).toBeVisible();
	await expect(page.getByRole("menuitem", { name: "曲を送る" })).toBeVisible();
});

test("PC は、この曲の切り抜きを動画の下に出し、右のパネルで切り抜く", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop", "PC だけ");
	await openSong(page);
	await expect(page.getByRole("heading", { name: /この曲の切り抜き|この動画の切り抜き/ })).toBeVisible();
	const panel = page.getByRole("region", { name: "切り抜く" });
	await expect(panel.getByRole("button", { name: "ここから" })).toBeVisible();
	await expect(panel.getByText("スペースキーでも「ここから」「ここまで」")).toBeVisible();
});
