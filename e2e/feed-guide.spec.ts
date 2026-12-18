import { expect, test } from "./fixtures";

// 初めての端末にする（最初の1回だけ、見たことの印を消す）
const firstVisit = async (page: import("@playwright/test").Page) =>
	page.addInitScript(() => {
		if (sessionStorage.getItem("cleared")) return;
		localStorage.removeItem("cool:feed-guide-seen");
		localStorage.removeItem("cool:welcome-seen");
		sessionStorage.setItem("cleared", "1");
	});

test("初めてフィードを開くと、見かたを4枚で出す。最後は「はじめる」で閉じ、次からは出さない", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	const guide = page.getByRole("dialog");
	await expect(guide).toBeVisible();
	// フィードでは「初めて来たときの案内」を出さず、見かただけを出す
	await expect(page.getByRole("dialog", { name: "cool へようこそ" })).toHaveCount(0);
	await expect(guide.getByRole("heading", { name: /次の切り抜きへ/ })).toBeVisible();
	for (const title of ["音の大きさは、ここで", "気に入ったら、札で反応", "この曲で、あなたも切り抜く"]) {
		await guide.getByRole("button", { name: "次へ" }).click();
		await expect(guide.getByRole("heading", { name: title })).toBeVisible();
	}
	await expect(guide.getByRole("button", { name: "とばす" })).toHaveCount(0);
	await guide.getByRole("button", { name: "はじめる" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await page.reload();
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	// 見かたを見たら、ほかのページで案内も出さない（2つを続けて出さない）
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("見かたは「とばす」で閉じられる", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await page.getByRole("dialog").getByRole("button", { name: "とばす" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});
