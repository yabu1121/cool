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
