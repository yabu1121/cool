import { expect, test } from "./fixtures";

test("曲を探して、時間で区間を決めて投稿し、反応して、消す", async ({ page }) => {
	await page.goto("/post");
	await page.getByRole("searchbox").fill("マリーゴールド あいみょん");
	await page
		.getByRole("button", { name: /マリーゴールド/ })
		.or(page.getByRole("link", { name: /マリーゴールド/ }))
		.first()
		.click();
	await expect(page).toHaveURL(/\/songs\/\d+/);
	const picker = page.getByRole("region", { name: "動画を選ぶ" });
	await expect(picker.or(page.getByRole("textbox", { name: "時間" }))).toBeVisible();
	if (await picker.isVisible()) {
		await expect(picker.getByRole("button", { name: "本家順" })).toHaveAttribute("aria-pressed", "true");
		await picker.locator(".video-list .result").first().click();
		await expect(page).toHaveURL(/[?&]v=/);
	}

	const time = page.getByRole("textbox", { name: "時間" });
	await time.fill("1:00");
	await page.getByRole("button", { name: "決める" }).click();
	await page.getByRole("button", { name: "終わり +1秒" }).click();
	await expect(page.getByText("種類を選ぶと投稿されます")).toBeVisible();
	const intro = page.getByRole("button", { name: "イントロ", exact: true });
	await expect(intro).toBeDisabled();
	await page.getByRole("checkbox", { name: /利用規約/ }).check();
	await page.getByRole("button", { name: "イントロ", exact: true }).click();
	await expect(page.getByRole("button", { name: "共有する" })).toBeVisible();
	await expect(page.getByRole("status").filter({ hasText: "投稿しました" })).toBeVisible();
	// 投稿したらそのままフィードへ。いま投稿した切り抜きが先頭に来る
	await page.getByRole("link", { name: "フィードで見る" }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('.slide[data-index="0"]')).toHaveAttribute("aria-label", /マリーゴールド 1:00から/);

	const tokens = await page.evaluate(() => JSON.parse(localStorage.getItem("cool:tokens") ?? "{}") as Record<string, string>);
	const ids = Object.keys(tokens);
	const id = ids[ids.length - 1];
	expect(id).toBeTruthy();

	await page.goto(`/c/${id}`);
	const rx = page.getByRole("group", { name: "リアクション" }).getByRole("button").first();
	await expect(rx).toHaveAccessibleName(/ 0$/);
	await rx.click();
	await expect(rx).toHaveAccessibleName(/ 1$/);
	await rx.click();
	await expect(rx).toHaveAccessibleName(/ 0$/);

	const res = await page.request.delete(`/api/moments/${id}`, {
		data: { token: tokens[id] },
		headers: { Origin: new URL(page.url()).origin },
	});
	expect(res.ok()).toBeTruthy();
	const gone = await page.request.get(`/api/moments/${id}`);
	expect(gone.status()).toBe(404);
});
