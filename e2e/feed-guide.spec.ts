import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

type FakePlayer = { t: number; muted: boolean };

const moments = Array.from({ length: 5 }, (_, i) => ({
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

test.beforeEach(async ({ page }) => {
	await page.route(/\/api\/moments(\?.*)?$/, (r) => r.fulfill({ json: { moments, next: null } }));
	await page.route(/\/api\/moments\/\d+(\?.*)?$/, (r) => {
		const moment = moments.find((m) => r.request().url().includes(String(m.id)));
		return r.fulfill({ json: { moment, song: moment?.song } });
	});
	await page.route(/\/api\/moments\/\d+\/\w+/, (r) => r.fulfill({ json: { reactions: { cool: 1, shimiru: 0, agaru: 0, toriha: 0 } } }));
});

const player = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer }) as FakePlayer);
const endClip = (page: Page) =>
	page.evaluate(() => {
		(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer.t = 9999;
	});

// 初めての端末にする（最初の1回だけ、見たことの印を消す）
const firstVisit = async (page: Page) =>
	page.addInitScript(() => {
		if (sessionStorage.getItem("cleared")) return;
		localStorage.removeItem("cool:feed-guide-seen");
		sessionStorage.setItem("cleared", "1");
	});

const openGuide = async (page: Page) => {
	await page.goto("/");
	await page.getByRole("button", { name: "使い方" }).click();
	return page.getByRole("dialog");
};

const slide = (page: Page, i: number) => page.locator(`.slide[data-index="${i}"]`);
const sound = (page: Page) => page.getByRole("button", { name: "音を出す" });
const swipe = (page: Page) => page.getByRole("button", { name: /次の曲$/ });
const react = (page: Page) => page.getByText("いいと思ったら押す");
const down = (page: Page) => page.keyboard.press("ArrowDown");

test("a first visit plays at once and teaches sound, next clip, then reactions", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	// 説明を挟まず、音なしで流れ始める
	await expect(page.locator(".feed-stage .fake-yt")).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(sound(page)).toBeInViewport();
	await expect.poll(async () => (await player(page)).muted).toBe(true);

	await sound(page).click();
	await expect.poll(async () => (await player(page)).muted).toBe(false);
	await expect(sound(page)).toHaveCount(0);
	await swipe(page).click();
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(slide(page, 1).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(react(page)).toHaveCount(0);

	await down(page);
	await expect(react(page)).toBeInViewport();
	await slide(page, 2)
		.getByRole("button", { name: /^カッケー！/ })
		.click();
	await expect(react(page)).toHaveCount(0);
	await expect(slide(page, 2).getByRole("button", { name: "カッケー！ 1" })).toHaveAttribute("aria-pressed", "true");
	// 押したものを戻す
	await slide(page, 2)
		.getByRole("button", { name: /^カッケー！/ })
		.click();

	await page.reload();
	await expect(slide(page, 0).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(sound(page)).toHaveCount(0);
});

test("sound works even when tapped before the player is ready", async ({ page }) => {
	await firstVisit(page);
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("https://www.youtube.com/iframe_api", async (r) => {
		await held;
		await r.fallback();
	});
	await page.goto("/");
	await sound(page).click();
	await expect(swipe(page)).toBeVisible();
	release();
	await expect.poll(async () => page.evaluate(() => (window as unknown as { __ytPlays?: number }).__ytPlays ?? 0)).toBeGreaterThan(0);
	expect((await player(page)).muted).toBe(false);
	await expect(sound(page)).toHaveCount(0);
});

test("ignoring the steps still works, and each one goes away", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await expect(sound(page)).toBeVisible();
	await down(page);
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(sound(page)).toHaveCount(0);
	await expect(swipe(page)).toHaveCount(0);
	await down(page);
	await expect(react(page)).toBeVisible();
	await down(page);
	await expect(slide(page, 3)).toBeInViewport({ ratio: 0.9 });
	await expect(react(page)).toHaveCount(0);
});

test("a clip that ends by itself does not count as going next", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await sound(page).click();
	await expect(swipe(page)).toBeVisible();
	await endClip(page);
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(slide(page, 1).getByRole("button", { name: /次の曲$/ })).toBeVisible();
});

test("finished steps do not come back after visiting another page", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await sound(page).click();
	await swipe(page).click();
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await page.getByRole("link", { name: "曲を探す" }).click();
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.getByRole("link", { name: "フィード", exact: true }).click();
	await expect(page.locator(".feed-stage .fake-yt")).toBeVisible();
	await expect(sound(page)).toHaveCount(0);
	await expect(swipe(page)).toHaveCount(0);
});

test("a shared clip plays at once and leads to a reply after it is heard", async ({ page }) => {
	await firstVisit(page);
	await page.goto(`/c/${moments[1].id}`);
	await expect(page.getByText("届いた切り抜き", { exact: true })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(sound(page)).toBeInViewport();
	// 音を出すまでは聴いていないので、終わりまで流れてもお返しをすすめない
	await endClip(page);
	await expect.poll(async () => (await player(page)).t).toBeLessThan(9999);
	await expect(page.getByRole("link", { name: "お返しに1曲送る" })).toHaveCount(0);

	await sound(page).click();
	await expect(slide(page, 0).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(swipe(page)).toHaveCount(0);
	await endClip(page);
	await page.getByRole("link", { name: "お返しに1曲送る" }).click();
	await expect(page.getByRole("heading", { name: "お返しに1曲送る" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the guide goes back and forth with buttons and arrow keys", async ({ page }) => {
	const guide = await openGuide(page);
	await expect(guide.getByRole("button", { name: "戻る" })).toHaveCount(0);
	await guide.getByRole("button", { name: "次へ" }).click();
	await expect(guide.getByRole("heading", { name: "友だちに送れる" })).toBeVisible();
	await guide.getByRole("button", { name: "戻る" }).click();
	await expect(guide.getByRole("heading", { name: /次の曲/ })).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(guide.getByRole("heading", { name: "友だちに送れる" })).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(guide.getByRole("heading", { name: /次の曲/ })).toBeVisible();
});

test("the help button opens the guide any time", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.getByRole("button", { name: "使い方" }).click();
	await expect(page.getByRole("dialog").getByRole("heading", { name: /次の曲/ })).toBeVisible();
});

test("the guide fits on short screens", async ({ page }, info) => {
	const width = info.project.name === "phone" ? 320 : 1024;
	await page.setViewportSize({ width, height: 568 });
	const guide = await openGuide(page);
	for (let i = 0; i < 4; i++) {
		const next = guide.getByRole("button", { name: i < 3 ? "次へ" : "はじめる" });
		const button = (await next.boundingBox())!;
		// 浮かび上がる動きが終わった位置で見る
		await guide.locator(".guide-step").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
		const words = (await guide.locator(".guide-words").boundingBox())!;
		const dots = (await guide.locator(".guide-dots").boundingBox())!;
		expect(button.y + button.height).toBeLessThanOrEqual(568);
		expect(words.y + words.height).toBeLessThanOrEqual(dots.y + 1);
		if (i < 3) await next.click();
	}
});
