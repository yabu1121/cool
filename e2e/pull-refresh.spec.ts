import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// 指で上から下へ引っぱる（タッチの動きを1つずつ送る）
const pull = async (page: Page, dy: number, x = 195, y = 260) => {
	const cdp = await page.context().newCDPSession(page);
	const point = (py: number) => [{ x, y: py, id: 1 }];
	await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(y) });
	for (let i = 1; i <= 12; i++) {
		await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(y + (dy * i) / 12) });
		await page.waitForTimeout(16);
	}
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};

const counter = (page: Page, path: RegExp) => {
	const box = { n: 0 };
	page.on("request", (r) => {
		if (path.test(new URL(r.url()).pathname)) box.n += 1;
	});
	return box;
};

test("曲を探す：スマホのブラウザで、いちばん上から下に引っぱると、回る印が出て読み直す", async ({ page, isMobile }) => {
	test.skip(!isMobile, "スマホだけ");
	const songs = counter(page, /^\/api\/songs$/);
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect.poll(() => songs.n).toBeGreaterThan(0);
	await page.waitForTimeout(500);
	const before = songs.n;
	await pull(page, 260);
	await expect(page.locator(".ptr.busy")).toBeVisible();
	await expect.poll(() => songs.n).toBeGreaterThan(before);
	await expect(page.locator(".ptr.busy")).toHaveCount(0);
});

test("曲を探す：少しだけ引っぱって離したときは読み直さない", async ({ page, isMobile }) => {
	test.skip(!isMobile, "スマホだけ");
	const songs = counter(page, /^\/api\/songs$/);
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await page.waitForTimeout(800);
	const before = songs.n;
	await pull(page, 60);
	await page.waitForTimeout(500);
	expect(songs.n).toBe(before);
	await expect(page.locator(".ptr.busy")).toHaveCount(0);
});

test("フィード：スマホのブラウザで、いちばん上から下に引っぱると読み直す", async ({ page, isMobile }) => {
	test.skip(!isMobile, "スマホだけ");
	const feed = counter(page, /^\/api\/moments$/);
	await page.goto("/");
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await expect.poll(() => feed.n).toBeGreaterThan(0);
	await page.waitForTimeout(500);
	const before = feed.n;
	await pull(page, 260, 195, 300);
	await expect(page.locator(".ptr.busy")).toBeVisible();
	await expect.poll(() => feed.n).toBeGreaterThan(before);
});

test("PC では引っぱって更新の印を出さない", async ({ page, isMobile }) => {
	test.skip(isMobile, "PC だけ");
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.locator(".ptr")).toHaveCount(0);
});
