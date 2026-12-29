import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const COUNT = 120;
const PAGE = 50;

const summary = (i: number) => ({
	song: {
		id: String(8_000_000 + i),
		title: `song ${i}`,
		artistId: "8",
		artistName: "e2e",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200000,
	},
	total: 1,
	score: 1,
	kinds: { intro: 1 },
	top: { id: 8_000_000 + i, seconds: 3, endSeconds: 9, kind: "intro", body: "", likes: 0, createdAt: "2026-12-01T00:00:00Z" },
	marks: [],
});

// 返す数だけ変えて、サーバーと同じ形で返す。fail が true の間は続きを断る
const serve = async (page: Page, state = { fail: false }) => {
	await page.route("**/api/songs?*", (r) => {
		const offset = Number(new URL(r.request().url()).searchParams.get("offset") ?? 0);
		if (offset > 0 && state.fail) return r.fulfill({ status: 500, json: { error: "e2e" } });
		const songs = Array.from({ length: COUNT }, (_, i) => summary(i)).slice(offset, offset + PAGE);
		return r.fulfill({ json: { songs, total: COUNT } });
	});
	return state;
};

const rows = (page: Page) => page.locator(".ex-list > li");
const toBottom = (page: Page) => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

test("the song list loads to the end while scrolling", async ({ page }) => {
	await serve(page);
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: /すべての曲/ })).toContainText(String(COUNT));
	await expect(rows(page)).toHaveCount(PAGE);
	await toBottom(page);
	await expect(rows(page)).toHaveCount(PAGE * 2);
	await toBottom(page);
	await expect(rows(page)).toHaveCount(COUNT);
	await expect(page.locator(".ex-more")).toHaveCount(0);
	const titles = await rows(page).locator(".ex-row-title").allTextContents();
	expect(new Set(titles).size).toBe(COUNT);
});

test("counts by kind include every song, not only the first page", { tag: "@once" }, async ({ page }) => {
	await serve(page);
	await page.goto("/songs");
	await expect(page.getByRole("group", { name: "種類で絞る" }).getByRole("button", { name: /イントロ/ })).toContainText(String(COUNT));
});

test("the list keeps its length after opening a song and coming back", async ({ page }) => {
	await serve(page);
	await page.goto("/songs");
	await expect(rows(page)).toHaveCount(PAGE);
	await toBottom(page);
	await expect(rows(page)).toHaveCount(PAGE * 2);
	await rows(page).nth(70).getByRole("link").click();
	await expect(page).toHaveURL(/\/songs\/8000070/);
	await page.goBack();
	await expect.poll(() => rows(page).count()).toBeGreaterThanOrEqual(PAGE * 2);
});

test("a failed page can be loaded again with a button", { tag: "@once" }, async ({ page }) => {
	const state = await serve(page, { fail: true });
	await page.goto("/songs");
	await expect(rows(page)).toHaveCount(PAGE);
	await toBottom(page);
	const again = page.getByRole("button", { name: "続きを読み込む" });
	await expect(again).toBeVisible();
	state.fail = false;
	await again.click();
	await expect.poll(() => rows(page).count()).toBeGreaterThanOrEqual(PAGE * 2);
});
