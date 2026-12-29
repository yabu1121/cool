import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const COUNT = 50;
const PAGE = 30;
const moments = Array.from({ length: COUNT }, (_, i) => ({
	id: 9500 - i,
	songId: `song-${i}`,
	seconds: 10,
	endSeconds: 40,
	youtubeId: `vid${i}`,
	kind: "intro",
	body: "",
	likes: 0,
	authorKey: null,
	createdAt: new Date(1_700_000_000_000 - i * 1000).toISOString(),
	reactions: {},
	song: {
		id: `song-${i}`,
		title: `Song ${i}`,
		artistId: "a",
		artistName: "Test",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200_000,
		youtubeId: `vid${i}`,
	},
}));

// 1ページ目は30件、続きは残りの20件。fail の間は続きを返さない
const serve = async (page: Page, opts: { fail?: boolean } = {}) => {
	const calls = { more: 0 };
	await page.route(/\/api\/moments(\?.*)?$/, (r) => {
		const before = new URL(r.request().url()).searchParams.get("before");
		if (!before) return r.fulfill({ json: { moments: moments.slice(0, PAGE), next: "1_1" } });
		calls.more += 1;
		if (opts.fail) return r.fulfill({ status: 500, json: { error: "x" } });
		return r.fulfill({ json: { moments: moments.slice(PAGE), next: null } });
	});
	return calls;
};

const title = (page: Page, i: number) => page.locator(`.slide[data-index="${i}"] .title`).first();
const jump = (page: Page, i: number) => page.locator(`.slide[data-index="${i}"]`).evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));

test("feed loads older clips near the end, then wraps to the first clip", { tag: "@once" }, async ({ page }) => {
	const calls = await serve(page);
	await page.goto("/");
	await expect(title(page, 0)).toHaveText("Song 0");
	await page.waitForTimeout(500);
	expect(calls.more).toBe(0);

	await jump(page, 25);
	await expect(title(page, 30)).toHaveText("Song 30");
	await expect(page.locator(".slide[data-index]")).toHaveCount(COUNT);
	expect(calls.more).toBe(1);

	await jump(page, 49);
	await expect(title(page, 50)).toHaveText("Song 0");
	expect(calls.more).toBe(1);
});

test("feed returns to a clip from an older page", { tag: "@once" }, async ({ page }) => {
	await serve(page);
	await page.goto("/");
	await expect(title(page, 0)).toHaveText("Song 0");
	await jump(page, 25);
	await expect(title(page, 40)).toHaveText("Song 40");
	await jump(page, 35);
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytLoads: string[] }).__ytLoads.at(-1))).toBe("vid35");
	await page.locator('.slide[data-index="35"] .fd-song').click();
	await expect(page).toHaveURL(/song-35/);
	await page.goBack();
	await expect(title(page, 35)).toBeInViewport();
	await page.waitForTimeout(500);
	await expect(title(page, 35)).toBeInViewport();
	await expect(title(page, 49)).toHaveText("Song 49");
});

test("feed wraps with what it has when older clips cannot be loaded", { tag: "@once" }, async ({ page }) => {
	const calls = await serve(page, { fail: true });
	await page.goto("/");
	await expect(title(page, 0)).toHaveText("Song 0");
	await jump(page, 29);
	await expect(title(page, 30)).toHaveText("Song 0", { timeout: 15_000 });
	expect(calls.more).toBe(3);
});

test("feed keeps up with a swipe made while older clips are being added", { tag: "@once" }, async ({ page }) => {
	await serve(page);
	await page.goto("/");
	await expect(title(page, 0)).toHaveText("Song 0");
	// 続きが並んだ瞬間に、次の1枚へめくる
	await page.evaluate(() => {
		const box = document.querySelector(".feedbox")!;
		const watch = new MutationObserver(() => {
			if (!box.querySelector('.slide[data-index="30"]')) return;
			watch.disconnect();
			box.querySelector('.slide[data-index="26"]')!.scrollIntoView({ block: "start", behavior: "instant" });
		});
		watch.observe(box, { childList: true });
	});
	await jump(page, 25);
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytLoads: string[] }).__ytLoads.at(-1))).toBe("vid26");
});
