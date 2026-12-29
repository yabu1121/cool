import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const SONG = "1648876333";

const firstCut = async (page: Page) =>
	page.addInitScript(() => {
		if (sessionStorage.getItem("cleared")) return;
		localStorage.removeItem("cool:cut-guide-seen");
		localStorage.removeItem("cool:agreed");
		sessionStorage.setItem("cleared", "1");
	});

const open = async (page: Page) => {
	await page.goto(`/songs/${SONG}/cut`);
	const tap = page.getByRole("button", { name: "今のとこ！" });
	const picker = page.getByRole("region", { name: "動画を選ぶ" });
	await expect(tap.or(picker)).toBeVisible();
	if (await picker.isVisible()) await page.locator(".video-list .result").first().click();
	await expect(tap).toBeVisible();
	return tap;
};

test("the first cut is guided from marking to posting, once", async ({ page }) => {
	await firstCut(page);
	const tap = await open(page);
	await expect(page.getByText("聴きながら、いいところで押してみる")).toBeVisible();
	await expect(tap).toHaveClass(/tour-ring/);
	await tap.click();

	await expect(page.getByText("長さを直せる")).toBeVisible();
	await page.getByRole("button", { name: "5秒長くする" }).click();
	await expect(page.getByText("長さを直せる")).toHaveCount(0);
	const post = page.getByRole("button", { name: "切り抜いてフィードに出す" });
	await expect(post).toBeDisabled();
	await page.getByRole("checkbox").check();
	await expect(post).toBeInViewport({ ratio: 1 });
	await post.click();
	await expect(page.getByText("投稿しました")).toBeVisible();

	// 投稿を消して、次からは案内を出さない
	await page.getByRole("button", { name: "取り消して直す" }).click();
	await expect(page.getByRole("button", { name: "切り抜く", exact: true })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: "今のとこ！" })).toBeVisible();
	await expect(page.getByText("聴きながら、いいところで押してみる")).toHaveCount(0);
});

test("the length can be left as it is", async ({ page }) => {
	await firstCut(page);
	await (await open(page)).click();
	await expect(page.getByText("長さを直せる")).toBeVisible();
	await page.getByRole("checkbox").check();
	await expect(page.getByRole("button", { name: "切り抜いてフィードに出す" })).toBeEnabled();
});

test("people who have cut before are not guided", async ({ page }) => {
	await firstCut(page);
	await page.addInitScript(() => localStorage.setItem("cool:tokens", JSON.stringify({ 1: "t" })));
	await open(page);
	await expect(page.getByText("聴きながら、いいところで押してみる")).toHaveCount(0);
});
