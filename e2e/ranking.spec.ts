import { expect, test } from "./fixtures";

test("種類は横に並ぶ札で選び、押すとその種類で絞る", async ({ page }) => {
	await page.goto("/ranking?period=all");
	const kinds = page.getByRole("group", { name: "種類" });
	await expect(kinds.getByRole("button", { name: "すべて" })).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("combobox")).toHaveCount(0);
	await kinds.getByRole("button", { name: "イントロ" }).click();
	await expect(page).toHaveURL(/kind=intro/);
	await expect(kinds.getByRole("button", { name: "イントロ" })).toHaveAttribute("aria-pressed", "true");
});

test("1〜3位は表彰台に並び、数はアイコンと数だけ（+ を付けない）", async ({ page }) => {
	await page.goto("/ranking?period=all");
	const podium = page.getByRole("region", { name: "上位3つ" });
	await expect(podium.getByRole("link", { name: /^1位 / })).toBeVisible();
	await expect(podium.getByText(/^\+\d+$/)).toHaveCount(0);
	await expect(podium.getByLabel(/^リアクション \d+$/).first()).toBeVisible();
});

test("曲のランキングは、数を切り抜きの本数で出す", async ({ page }) => {
	await page.goto("/ranking?type=songs&period=all");
	await expect(page.getByText("切り抜きが多い曲")).toBeVisible();
	await expect(
		page
			.getByRole("region", { name: "上位3つ" })
			.getByLabel(/^切り抜き \d+本$/)
			.first(),
	).toBeVisible();
});

test("絞った種類にまだないときは、表彰台の形を残して、その種類で切り抜くボタンを出す", async ({ page }) => {
	await page.goto("/ranking?kind=bass");
	const podium = page.getByRole("region", { name: "上位3つ" });
	await expect(podium.getByText("まだありません")).toHaveCount(3);
	await expect(page.getByText(/今週の「ベース」の切り抜きは/)).toBeVisible();
	await expect(page.getByRole("link", { name: "ベースで切り抜く" })).toHaveAttribute("href", "/post");
});

test("ランキングの API は offset と limit で続きを返し、100位までで止まる", async ({ request }) => {
	const ok = await request.get("/api/ranking?type=moments&period=all&offset=0&limit=50");
	expect(ok.status()).toBe(200);
	const body = (await ok.json()) as { moments: unknown[]; hasMore: boolean };
	expect(body.moments.length).toBeLessThanOrEqual(50);
	expect(typeof body.hasMore).toBe("boolean");
	// 99位から50件を頼んでも、100位までしか返さず、続きはない
	const tail = (await (await request.get("/api/ranking?type=songs&period=all&offset=99&limit=50")).json()) as { songs: unknown[]; hasMore: boolean };
	expect(tail.songs.length).toBeLessThanOrEqual(1);
	expect(tail.hasMore).toBe(false);
	for (const q of ["offset=100", "offset=-1", "limit=0", "limit=51", "offset=1.5"]) expect((await request.get(`/api/ranking?${q}`)).status()).toBe(400);
});
