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
		for (const key of ["feed", "cut", "pick"]) localStorage.removeItem(`cool:${key}-guide-seen`);
		sessionStorage.setItem("cleared", "1");
	});

const slide = (page: Page, i: number) => page.locator(`.slide[data-index="${i}"]`);
const listen = (page: Page) => page.getByRole("button", { name: /^ここから聴く/ });
const plays = (page: Page) => page.evaluate(() => (window as unknown as { __ytPlays?: number }).__ytPlays ?? 0);
const state = (page: Page) => page.evaluate(() => (window as unknown as { __ytPlayer?: { state: number } }).__ytPlayer?.state);
const swipe = (page: Page) => page.getByRole("button", { name: /次の曲$/ });
const react = (page: Page) => page.getByText("いいと思ったら押す");
const cut = (page: Page) => page.getByText("好きな曲を切り抜いてみる");
const pick = (page: Page) => page.getByText("好きな曲の名前を入れる");
// 案内は、少しのあいだ見えていないと「見せた」と数えない
const look = (page: Page) => page.waitForTimeout(1000);
const down = (page: Page) => page.keyboard.press("ArrowDown");

test("a first visit waits for a tap and leads from listening to cutting a song", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	// 音なしでは流さず、押されるのを待つ
	await expect(page.locator(".feed-stage .fake-yt")).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(listen(page)).toBeInViewport();
	await page.waitForTimeout(500);
	expect(await plays(page)).toBe(0);
	expect((await player(page)).t).toBe(10);

	await listen(page).click();
	await expect.poll(() => state(page)).toBe(1);
	expect((await player(page)).muted).toBe(false);
	await expect(listen(page)).toHaveCount(0);
	await swipe(page).click();
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(slide(page, 1).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(react(page)).toBeInViewport();
	// 送っている途中で押すと、Playwright が押す場所を探して画面を動かしてしまう
	await expect.poll(async () => (await slide(page, 1).boundingBox())?.y).toBe(0);
	await slide(page, 1)
		.getByRole("button", { name: /^カッケー！/ })
		.click();
	await expect(react(page)).toHaveCount(0);
	// 数が増えたのを見せてから、✂へ誘う
	await expect(slide(page, 1).getByRole("button", { name: "カッケー！ 1" })).toHaveAttribute("aria-pressed", "true");
	await expect(cut(page)).toBeInViewport();
	await expect(slide(page, 1).getByRole("button", { name: "友だちに送る" })).toBeHidden();
	await expect(page.locator(".cut-btn:visible")).toHaveCSS("outline-style", "solid");
	await page.locator(".cut-btn:visible").click();

	await expect(pick(page)).toBeInViewport();
	await page.getByRole("searchbox").or(page.getByPlaceholder("曲名か YouTube のリンク")).first().fill("a");
	await expect(pick(page)).toHaveCount(0);
	await page.goto("/post");
	await expect(page.getByRole("heading", { name: "どの曲を切り抜く？" })).toBeVisible();
	await expect(pick(page)).toHaveCount(0);

	await page.goto("/");
	await expect(slide(page, 0).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(listen(page)).toHaveCount(0);
});

test("listening works even when tapped before the player is ready", async ({ page }) => {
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
	await listen(page).click();
	await expect(swipe(page)).toBeVisible();
	release();
	await expect.poll(() => plays(page)).toBeGreaterThan(0);
	expect((await player(page)).muted).toBe(false);
	await expect(listen(page)).toHaveCount(0);
});

test("ignoring the steps still works, and each one goes away", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await expect(listen(page)).toBeVisible();
	await down(page);
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(listen(page)).toHaveCount(0);
	await expect(swipe(page)).toHaveCount(0);
	await expect(react(page)).toBeVisible();
	await look(page);
	await down(page);
	await expect(slide(page, 2)).toBeInViewport({ ratio: 0.9 });
	await expect(react(page)).toHaveCount(0);
	await expect(cut(page)).toBeVisible();
	await look(page);
	await down(page);
	await expect(slide(page, 3)).toBeInViewport({ ratio: 0.9 });
	await expect(cut(page)).toHaveCount(0);
	await expect(slide(page, 3).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(page.locator(".cut-btn:visible")).toHaveCSS("outline-style", "none");
});

test("people who have cut before are not led to cutting", async ({ page }) => {
	await firstVisit(page);
	await page.addInitScript(() => localStorage.setItem("cool:tokens", JSON.stringify({ 1: "t" })));
	await page.goto("/");
	await expect(listen(page)).toBeVisible();
	await down(page);
	await expect(react(page)).toBeVisible();
	await look(page);
	await down(page);
	await expect(slide(page, 2)).toBeInViewport({ ratio: 0.9 });
	await expect(react(page)).toHaveCount(0);
	await expect(cut(page)).toHaveCount(0);
	await page.goto("/post");
	await expect(page.getByRole("heading", { name: "どの曲を切り抜く？" })).toBeVisible();
	await expect(pick(page)).toHaveCount(0);
});

test("scrolling with a wheel goes to the next clip on desktop", async ({ page, isMobile }) => {
	test.skip(isMobile, "スマホにはホイールがない");
	await firstVisit(page);
	await page.goto("/");
	await listen(page).click();
	await expect(page.getByRole("button", { name: "↓ キーかスクロールで次の曲" })).toBeVisible();
	await page.mouse.move(700, 600);
	await page.mouse.wheel(0, 900);
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(react(page)).toBeVisible();
});

test("a clip that ends by itself does not count as going next", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await listen(page).click();
	await expect(swipe(page)).toBeVisible();
	await endClip(page);
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await expect(slide(page, 1).getByRole("button", { name: /次の曲$/ })).toBeVisible();
});

test("finished steps do not come back after visiting another page", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await listen(page).click();
	await swipe(page).click();
	await expect(slide(page, 1)).toBeInViewport({ ratio: 0.9 });
	await page.getByRole("link", { name: "曲を探す" }).click();
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.getByRole("link", { name: "フィード", exact: true }).click();
	await expect(page.locator(".feed-stage .fake-yt")).toBeVisible();
	await expect(listen(page)).toHaveCount(0);
	await expect(swipe(page)).toHaveCount(0);
});

test("a shared clip waits for a tap and leads to a reply after it is heard", async ({ page }) => {
	await firstVisit(page);
	await page.goto(`/c/${moments[1].id}`);
	await expect(page.getByText("届いた切り抜き", { exact: true })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(listen(page)).toBeInViewport();
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer: { vid: string } }).__ytPlayer.vid)).toBe("vid1");
	expect(await plays(page)).toBe(0);

	await listen(page).click();
	await expect(slide(page, 0).getByRole("button", { name: "友だちに送る" })).toBeVisible();
	await expect(swipe(page)).toHaveCount(0);
	await endClip(page);
	await page.getByRole("link", { name: "お返しに1曲送る" }).click();
	await expect(page.getByRole("heading", { name: "お返しに1曲送る" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a step passed in a flash is shown again on the next clip", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await expect(listen(page)).toBeVisible();
	await down(page);
	await expect(react(page)).toBeVisible();
	await down(page);
	await expect(slide(page, 2)).toBeInViewport({ ratio: 0.9 });
	await expect(react(page)).toBeVisible();
	await expect(cut(page)).toHaveCount(0);
});

// 音つきの自動再生を止めるブラウザ（iPhone など）
const blockAutoplay = (page: Page, on: boolean | "always") => page.evaluate((v) => Object.assign(window, { __blockAutoplay: v }), on);

test("a returning visitor is asked to tap instead of getting a silent video", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("cool:dev-sound", "1");
		Object.assign(window, { __blockAutoplay: true });
	});
	await page.goto("/");
	await expect(listen(page)).toBeInViewport();
	expect((await player(page)).muted).toBe(false);
	expect(await state(page)).not.toBe(1);

	await blockAutoplay(page, false);
	await listen(page).click();
	await expect.poll(() => state(page)).toBe(1);
	expect((await player(page)).muted).toBe(false);
	await expect(listen(page)).toHaveCount(0);
	await expect(slide(page, 0).getByRole("button", { name: "友だちに送る" })).toBeVisible();
});

test("falls back to a muted video only when sound is blocked even after a tap", async ({ page }) => {
	await firstVisit(page);
	await page.addInitScript(() => Object.assign(window, { __blockAutoplay: true }));
	await page.goto("/");
	// 準備ができる前に押した分は、押したことが動画に届かないので、もう一度待つ
	await expect.poll(() => state(page)).toBe(5);
	await listen(page).click();
	await expect(page.getByRole("button", { name: "音を出す" })).toBeVisible();
	expect((await player(page)).muted).toBe(true);
	expect(await state(page)).toBe(1);
});
