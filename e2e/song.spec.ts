import { expect, test } from "./fixtures";

const openSong = async (page: import("@playwright/test").Page) => {
	await page.goto("/songs/1648876333/cut");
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
	// リアクションは iOS と同じく、一覧からも付けられる
	await expect(sheet.getByRole("group", { name: "リアクション" }).first()).toBeVisible();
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
	await expect(page.locator(".sg-clips-card").getByRole("group", { name: "リアクション" }).first()).toBeVisible();
	const panel = page.getByRole("region", { name: "切り抜く" });
	await expect(panel.getByRole("button", { name: "ここから" })).toBeVisible();
	await expect(panel.getByText("スペースキーでも「ここから」「ここまで」")).toBeVisible();
});

test("シークバーのつまみと円盤の針は、位置が届くあいだも毎フレームなめらかに動き、止めるとその場で止まる", async ({ page }) => {
	await openSong(page);
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer: { state: number } }).__ytPlayer.state)).toBe(1);
	// 位置は 0.2 秒ごとにしか届かないが、つまみはその間も動く（0.5 秒で 10 回見て、ほとんど毎回ちがう位置）
	const sample = () =>
		page.evaluate(async () => {
			const seen: string[] = [];
			for (let i = 0; i < 10; i++) {
				await new Promise((r) => setTimeout(r, 50));
				seen.push(
					`${(document.querySelector(".scrub-now") as HTMLElement).style.left}|${(document.querySelector(".dial .head.live") as SVGElement | null)?.style.transform ?? ""}`,
				);
			}
			return seen;
		});
	const moving = await sample();
	expect(new Set(moving.map((s) => s.split("|")[0])).size).toBeGreaterThanOrEqual(7);
	expect(new Set(moving.map((s) => s.split("|")[1])).size).toBeGreaterThanOrEqual(7);
	// 読み込んで間もないうちに止めると、自動再生が止められたと見て流し直すので、少し待ってから止める
	await page.waitForTimeout(1300);
	await page.getByRole("button", { name: "一時停止" }).click();
	await page.waitForTimeout(300);
	const still = await sample();
	expect(new Set(still).size).toBe(1);
});

test("開いてすぐ一時停止しても、自動再生の流し直しでまた流れ出さない", async ({ page }) => {
	await openSong(page);
	await page.getByRole("button", { name: "一時停止" }).click();
	await expect(page.getByRole("button", { name: "再生", exact: true })).toBeVisible();
	// 自動再生が止められたかを見る 1.2 秒を過ぎても、止まったまま
	await page.waitForTimeout(1800);
	expect(await page.evaluate(() => (window as unknown as { __ytPlayer: { state: number } }).__ytPlayer.state)).toBe(2);
	await expect(page.getByRole("button", { name: "再生", exact: true })).toBeVisible();
});

test("自分の切り抜きにも、この曲の切り抜きの一覧からリアクションを付けて取り消せる", async ({ page }, info) => {
	await openSong(page);
	await page.getByRole("textbox", { name: "時間" }).fill("0:20");
	await page.getByRole("button", { name: "決める" }).click();
	await page.getByRole("checkbox", { name: /利用規約/ }).check();
	await page.getByRole("button", { name: "イントロ", exact: true }).click();
	await expect(page.getByRole("status").filter({ hasText: "投稿しました" })).toBeVisible();

	const phone = info.project.name === "phone";
	if (phone) await page.getByRole("button", { name: /この曲の切り抜き/ }).click();
	const list = phone ? page.getByRole("dialog", { name: "この曲の切り抜き" }) : page.locator(".sg-clips-card");
	const cool = list
		.getByRole("listitem")
		.filter({ hasText: "自分の切り抜き" })
		.first()
		.getByRole("group", { name: "リアクション" })
		.getByRole("button")
		.first();
	await expect(cool).toHaveAttribute("aria-pressed", "false");
	await cool.click();
	await expect(cool).toHaveAttribute("aria-pressed", "true");
	await expect(cool).toHaveAccessibleName(/ 1$/);
	await cool.click();
	await expect(cool).toHaveAttribute("aria-pressed", "false");
	await expect(cool).toHaveAccessibleName(/ 0$/);

	// 後のテストに残さないよう、投稿を取り消す
	if (phone) await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "取り消して直す" }).click();
	await expect(page.getByText("種類を押すと投稿")).toBeVisible();
});
