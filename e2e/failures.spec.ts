import { expect, test } from "./fixtures";

const song = (n: number) => ({
	id: `${9300 + n}`,
	title: `失敗の曲${n}`,
	artistId: "1",
	artistName: "テスト",
	albumName: null,
	artworkUrl: null,
	storeUrl: null,
	durationMs: 200_000,
	youtubeId: `fail${n}`,
});
const moment = (n: number) => ({
	id: 9300 + n,
	songId: song(n).id,
	seconds: 10,
	endSeconds: 20,
	youtubeId: `fail${n}`,
	kind: "intro",
	body: "",
	likes: 0,
	authorKey: "someone",
	createdAt: new Date().toISOString(),
	reactions: { cool: 0, shimiru: 0, agaru: 0, toriha: 0 },
});
const feed = { moments: [1, 2, 3].map((n) => ({ ...moment(n), song: song(n) })), next: null };
const detail = {
	song: song(1),
	videos: [1, 2].map((n) => ({ youtubeId: `fail${n}`, title: `失敗の曲1 ${n}`, channel: "テスト", seconds: 200, views: 1, kind: "official" })),
	moments: [moment(1)],
	ownIds: [],
};

test("shows a retry and a way out when a song cannot be loaded", { tag: "@once" }, async ({ page }) => {
	let down = true;
	await page.route("**/api/songs/9301", (r) => (down ? r.abort() : r.fulfill({ json: detail })));
	for (const path of ["/songs/9301", "/songs/9301/cut"]) {
		down = true;
		await page.goto(path);
		await expect(page.getByRole("alert")).toContainText("通信できませんでした");
		await expect(page.getByRole("link", { name: "曲を探す" }).last()).toBeVisible();
		down = false;
		await page.getByRole("button", { name: "もう一度" }).click();
		await expect(page.getByText("失敗の曲1").first()).toBeVisible();
	}
});

test("keeps the cut page when reloading in the background fails", { tag: "@once" }, async ({ page }) => {
	let calls = 0;
	await page.route("**/api/songs/9301", (r) => {
		calls += 1;
		return calls <= 2 ? r.fulfill({ json: detail }) : r.abort();
	});
	await page.goto("/songs/9301/cut?v=fail1");
	await expect(page.getByRole("button", { name: /今のとこ/ })).toBeVisible();
	const before = calls;
	calls = 2;
	await page.evaluate(() => {
		history.pushState(history.state, "", "/songs/9301/cut?v=fail2");
		dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
	});
	await expect.poll(() => calls).toBeGreaterThan(Math.max(2, before - 1));
	await expect(page.getByRole("button", { name: /今のとこ/ })).toBeVisible();
	await expect(page.getByRole("alert")).toHaveCount(0);
});

test("still opens when the browser blocks storage", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			get() {
				throw new DOMException("denied", "SecurityError");
			},
		});
	});
	await page.goto("/");
	await expect(page.getByText("失敗の曲1").first()).toBeVisible();
});

test("does not mark a clip as reported when the report did not arrive", async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.route("**/api/moments/9301/report", (r) => r.fulfill({ status: 429, json: { error: "操作が多すぎます。少し待ってからもう一度どうぞ" } }));
	await page.goto("/");
	const slide = page.locator('.slide[data-index="0"]');
	await slide.getByRole("button", { name: "その他" }).click();
	await page.getByRole("button", { name: /報告する/ }).click();
	await page.locator(".ma-list").getByRole("button", { name: "その他", exact: true }).click();
	await expect(page.getByRole("alert")).toContainText("操作が多すぎます");
	expect(await page.evaluate(() => localStorage.getItem("cool:reported"))).toBeNull();
});

test("the menu button closes the open menu on desktop", async ({ page, isMobile }) => {
	test.skip(isMobile, "小窓は PC だけ");
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.goto("/");
	const more = page.locator('.slide[data-index="0"]').getByRole("button", { name: "その他" });
	await more.click();
	await expect(page.getByRole("dialog", { name: "切り抜きのその他" })).toBeVisible();
	await more.click();
	await expect(page.getByRole("dialog", { name: "切り抜きのその他" })).toHaveCount(0);
});

test("reactions keep focus and stay right when replies arrive out of order", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	let first: (() => Promise<void>) | undefined;
	await page.route("**/api/moments/9301/reactions", (r) => {
		const { kind } = r.request().postDataJSON() as { kind: string };
		if (kind === "shimiru") {
			first = () => r.fulfill({ json: { reactions: { cool: 0, shimiru: 1, agaru: 0, toriha: 0 } } });
			return;
		}
		return r.fulfill({ json: { reactions: { cool: 0, shimiru: 1, agaru: 1, toriha: 0 } } });
	});
	await page.goto("/");
	const slide = page.locator('.slide[data-index="0"]');
	await slide.getByRole("button", { name: /^シミル/ }).focus();
	await page.keyboard.press("Enter");
	await expect(slide.getByRole("button", { name: /^シミル/ })).toBeFocused();
	await slide.getByRole("button", { name: /^アガる/ }).click();
	await expect.poll(() => !!first).toBe(true);
	await first?.();
	await page.waitForTimeout(200);
	await expect(slide.getByRole("button", { name: "アガる！ 1" })).toHaveAttribute("aria-pressed", "true");
	await expect(slide.getByRole("button", { name: /^シミル.* 1$/ })).toHaveAttribute("aria-pressed", "true");
});

test("closing a sheet returns focus to the button that opened it", async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.goto("/");
	const send = page.locator('.slide[data-index="0"]').getByRole("button", { name: "友だちに送る" });
	await send.focus();
	await page.keyboard.press("Enter");
	await expect(page.locator("dialog[open]")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator("dialog[open]")).toHaveCount(0);
	await expect(send).toBeFocused();
});

test("stops skipping after one round when no video can be played", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.goto("/");
	await expect(page.getByText("失敗の曲1").first()).toBeVisible();
	const fail = () =>
		page.evaluate(() =>
			(window as unknown as { __ytPlayer?: { opts: { events: { onError: (e: { data: number }) => void } } } }).__ytPlayer?.opts.events.onError({ data: 150 }),
		);
	const loads = () => page.evaluate(() => (window as unknown as { __ytLoads?: string[] }).__ytLoads?.length ?? 0);
	await expect.poll(loads).toBe(1);
	for (let i = 0; i < 6; i++) {
		await fail();
		await page.waitForTimeout(900);
	}
	expect(await loads()).toBe(4);
	await expect(page.getByText("この動画は、いまここでは流せません。")).toBeVisible();
});

test("an arrived clip that cannot be played stays on screen", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.route("**/api/moments/9302", (r) => r.fulfill({ json: { moment: moment(2), song: song(2) } }));
	await page.goto("/c/9302");
	await expect(page.getByText("届いた切り抜き", { exact: true })).toBeVisible();
	await expect.poll(() => page.evaluate(() => !!(window as unknown as { __ytPlayer?: unknown }).__ytPlayer)).toBe(true);
	await page.evaluate(() =>
		(window as unknown as { __ytPlayer: { opts: { events: { onError: (e: { data: number }) => void } } } }).__ytPlayer.opts.events.onError({ data: 150 }),
	);
	await expect(page.getByRole("link", { name: "YouTube で開く" })).toBeVisible();
	await page.waitForTimeout(700);
	await expect(page.locator('.slide[data-index="0"]')).toBeInViewport({ ratio: 0.6 });
});

test("says so when the YouTube script cannot be loaded", { tag: "@once" }, async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: feed }));
	await page.route("https://www.youtube.com/iframe_api", (r) => r.abort());
	await page.goto("/");
	await expect(page.getByText("YouTube を読み込めませんでした。")).toBeVisible();
	// 文が出て中身が動いても、プレーヤーは動画の枠に重なったまま
	const top = (selector: string) =>
		page
			.locator(selector)
			.first()
			.evaluate((el) => el.getBoundingClientRect().top);
	await expect.poll(async () => Math.abs((await top(".feed-stage")) - (await top('.slide[data-index="0"] .slide-video .video')))).toBeLessThan(1);
});

test("opens another page from the top", async ({ page, isMobile }) => {
	test.skip(!isMobile, "PC は一覧の中をスクロールする");
	await page.goto("/songs");
	await expect(page.locator(".ex-list li").first()).toBeVisible();
	await page.evaluate(() => {
		document.body.style.minHeight = "4000px";
		scrollTo(0, 1500);
	});
	await page.locator('nav[aria-label="メニュー"] a:visible', { hasText: "ランキング" }).click();
	await expect(page).toHaveURL(/ranking/);
	// URL は、画面が描き替わるより先に変わる
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});
