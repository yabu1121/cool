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
