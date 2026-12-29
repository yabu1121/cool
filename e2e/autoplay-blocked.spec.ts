import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const moments = [1, 2].map((n) => ({
	id: 9300 + n,
	songId: `song-${n}`,
	seconds: 10,
	endSeconds: 40,
	youtubeId: `vid${n}`,
	kind: "intro",
	body: `切り抜き${n}`,
	likes: 0,
	authorKey: null,
	createdAt: new Date().toISOString(),
	reactions: {},
	song: {
		id: `song-${n}`,
		title: `テスト曲${n}`,
		artistId: "a",
		artistName: "テスト",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200_000,
		youtubeId: `vid${n}`,
	},
}));

type YtWindow = {
	__blockAutoplay?: boolean | "always";
	__ytStartDelay?: number;
	__ytPlays: number;
	__ytBlockedAt: number;
	__ytMutedAt: number;
	__ytPlayer?: { muted: boolean; state: number; vid: string };
};
const player = (page: Page) =>
	page.evaluate(() => {
		const p = (window as unknown as YtWindow).__ytPlayer;
		return p ? { muted: p.muted, state: p.state, vid: p.vid } : null;
	});

// 開発中は音を消して始めるので、音ありで始める設定にする（偽のプレーヤーなので音は鳴らない）
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("cool:dev-sound", "1");
		localStorage.setItem("cool:autoNext", "off");
	});
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
});

test("keeps the sound on when the next video is only slow to start", { tag: "@once" }, async ({ page }) => {
	await page.goto("/");
	await expect.poll(() => player(page)).toEqual({ muted: false, state: 1, vid: "vid1" });
	await page.evaluate(() => {
		(window as unknown as YtWindow).__ytStartDelay = 4_500;
	});
	await page.keyboard.press("ArrowDown");
	await expect.poll(() => player(page)).toEqual({ muted: false, state: -1, vid: "vid2" });
	await expect.poll(() => player(page), { timeout: 10_000 }).toEqual({ muted: false, state: 1, vid: "vid2" });
});

test("falls back to muted playback as soon as the browser blocks autoplay", { tag: "@once" }, async ({ page }) => {
	await page.addInitScript(() => {
		(window as unknown as YtWindow).__blockAutoplay = true;
	});
	await page.goto("/");
	await expect.poll(() => player(page), { timeout: 5_000 }).toEqual({ muted: true, state: 1, vid: "vid1" });
	await expect(page.locator('.slide[data-index="0"]').getByRole("button", { name: "フィードの音量" })).toHaveAttribute("data-muted", "true");
	// 時間切れを待たず、止められた合図で切り替わる
	const wait = await page.evaluate(() => {
		const w = window as unknown as YtWindow;
		return w.__ytMutedAt - w.__ytBlockedAt;
	});
	expect(wait).toBeLessThan(1_000);
});

test("retries only once when even muted playback is blocked", { tag: "@once" }, async ({ page }) => {
	await page.addInitScript(() => {
		(window as unknown as YtWindow).__blockAutoplay = "always";
	});
	await page.goto("/");
	await expect.poll(async () => (await player(page))?.muted).toBe(true);
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => (window as unknown as YtWindow).__ytPlays)).toBe(2);
});

test("does not restart a video the user has paused", { tag: "@once" }, async ({ page }) => {
	await page.clock.install();
	await page.goto("/");
	await expect.poll(async () => (await player(page))?.state).toBe(1);
	await page.locator(".feed-stage").click();
	await expect.poll(async () => (await player(page))?.state).toBe(2);
	await page.clock.runFor(12_000);
	expect(await player(page)).toEqual({ muted: false, state: 2, vid: "vid1" });
});
