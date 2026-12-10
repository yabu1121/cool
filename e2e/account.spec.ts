import { expect, test } from "./fixtures";

test("ログインしていないと、アカウントの削除はログインを求める", async ({ page, request }) => {
	await page.goto("/settings/delete");
	await expect(page.getByRole("heading", { name: "アカウントの削除" })).toBeVisible();
	await expect(page.getByRole("link", { name: "ログインする" })).toBeVisible();
	const res = await request.post("/api/me/delete", { data: { confirm: true } });
	expect(res.status()).toBe(401);
});
