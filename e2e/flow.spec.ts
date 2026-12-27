import { expect, test } from "./fixtures";

// Apple の検索は、seed に動画付きで入れた「マリーゴールド」を返す（本物は版の並びが変わり、動画のない曲が先頭に来ることがある）
const MARIGOLD = {
	kind: "song",
	trackId: 1402042897,
	trackName: "マリーゴールド",
	artistId: 1165017710,
	artistName: "あいみょん",
	collectionName: "マリーゴールド - Single",
	trackViewUrl: "https://music.apple.com/jp/album/1402042886?i=1402042897",
	trackTimeMillis: 308107,
};

test("曲を探して、時間で区間を決めて投稿し、反応して、消す", async ({ page }) => {
	await page.route(/itunes\.apple\.com\/search/, (r) =>
		r.fulfill({
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: JSON.stringify({ resultCount: 1, results: [MARIGOLD] }),
		}),
	);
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
		await picker.locator(".video-list .result").first().click();
		await expect(page).toHaveURL(/[?&]v=/);
	}

	const time = page.getByRole("textbox", { name: "時間" });
	await time.fill("1:00");
	await page.getByRole("button", { name: "決める" }).click();
	await page.getByRole("button", { name: "終わり +1秒" }).click();
	await expect(page.getByText("種類を押すと投稿")).toBeVisible();
	const intro = page.getByRole("button", { name: "イントロ", exact: true });
	await expect(intro).toBeDisabled();
	await page.getByRole("checkbox", { name: /利用規約/ }).check();
	await page.getByRole("button", { name: "イントロ", exact: true }).click();
	// 送る先は、開かなくてもその場に出る。別の曲を切り抜くなら、曲を選ぶ画面へ
	await expect(page.getByRole("region", { name: "友だちに送る" }).getByRole("link", { name: "LINE で送る" })).toBeVisible();
	await expect(page.getByRole("link", { name: "別の曲を切り抜く" })).toHaveAttribute("href", "/post");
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
