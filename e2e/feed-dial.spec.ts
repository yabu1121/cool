import { expect, test } from "./fixtures";

const moment = {
	id: 9101,
	songId: "song-dial",
	seconds: 10,
	endSeconds: 40,
	youtubeId: "viddial",
	kind: "intro",
	body: "レコードの切り抜き",
	likes: 0,
	authorKey: null,
	createdAt: new Date().toISOString(),
	reactions: {},
	song: {
		id: "song-dial",
		title: "テスト曲",
		artistId: "a",
		artistName: "テスト",
		albumName: null,
		artworkUrl: null,
		storeUrl: null,
		durationMs: 200_000,
		youtubeId: "viddial",
	},
};

test("feed record stops with the video and moves again on resume", { tag: "@once" }, async ({ page }) => {
	// 音を消して始めると、最初に押したときは止まらずに音が出る。音つき（偽のプレーヤーなので鳴らない）で始める
	await page.addInitScript(() => localStorage.setItem("cool:dev-sound", "1"));
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: [moment] } }));
	await page.goto("/");
	const dial = page.locator('.slide[data-index="0"] .fd-top .dial');
	// 外の輪の丸と、回るジャケットの今の角度
	const angles = () => dial.evaluate((el) => [".head", ".spin-in", ".spin"].map((c) => getComputedStyle(el.querySelector(c)!).transform));
	const moves = async () => {
		const before = await angles();
		await page.waitForTimeout(500);
		const after = await angles();
		return { head: before[0] !== after[0], cover: before[1] !== after[1] || before[2] !== after[2] };
	};

	await expect(dial.locator(".head")).toBeVisible();
	await expect.poll(moves).toEqual({ head: true, cover: true });

	await page.locator(".feed-stage").click();
	await expect(dial).toHaveClass(/paused/);
	// 止めた直後の1コマはまだ角度が決まっていないことがあるので、止まるまで待つ
	await expect.poll(moves).toEqual({ head: false, cover: false });
	await expect(dial.locator(".head")).toBeVisible();

	await page.locator(".feed-stage").click();
	await expect.poll(moves).toEqual({ head: true, cover: true });
});
