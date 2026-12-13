import { expect, test } from "./fixtures";

// 1秒ずつの切り抜きを3つ返す（偽のプレーヤーは 0.25 秒ずつ進むので、1秒で区間の終わりに着く）
const moments = [1, 2, 3].map((n) => ({
	id: 9000 + n,
	songId: `song-${n}`,
	seconds: 10,
	endSeconds: 11,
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

// 今いちばん上に来ている切り抜きの番号を、変わるたびにページの中で記録する（間引かずに順番を確かめるため）
const record = () => {
	const seen: number[] = [];
	(window as unknown as { __seen: number[] }).__seen = seen;
	setInterval(() => {
		const box = document.querySelector(".feedbox");
		if (!box) return;
		const top = box.getBoundingClientRect().top;
		const hit = [...box.querySelectorAll<HTMLElement>(".slide[data-index]")].find((s) => Math.abs(s.getBoundingClientRect().top - top) < 4);
		const i = hit ? Number(hit.dataset.index) : -1;
		if (i >= 0 && seen[seen.length - 1] !== i) seen.push(i);
	}, 50);
};

const seen = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __seen: number[] }).__seen);

test("フィードは区間を流し終えると次へ進み、最後のあとは最初の切り抜きが続き、件数は出さない", async ({ page }) => {
	await page.addInitScript(record);
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.goto("/");
	await expect(page.getByText("切り抜き1", { exact: true })).toBeVisible();
	await expect(page.getByText(/^\d+ \/ \d+$/)).toHaveCount(0);

	await expect.poll(async () => (await seen(page)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
	expect((await seen(page)).slice(0, 4)).toEqual([0, 1, 2, 3]);
	// 3件目のあとは、最初へ巻き戻さずに1件目がもう一度下に来る
	await expect(page.locator('.slide[data-index="3"] .title')).toHaveText("テスト曲1");
});

test("自動送りを切ると、同じ切り抜きをくり返す", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("cool:autoNext", "off"));
	await page.addInitScript(record);
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.goto("/");
	await expect(page.getByText("切り抜き1", { exact: true })).toBeVisible();

	// 区間（1秒）を何周かするあいだ待っても、1件目のまま
	await page.waitForTimeout(3_000);
	expect(await seen(page)).toEqual([0]);
});

type YtWindow = { __ytCreated: number; __ytLoads: string[]; __ytPlayer: { t: number; state: number } };
const yt = (page: import("@playwright/test").Page) =>
	page.evaluate(() => {
		const w = window as unknown as YtWindow;
		return { created: w.__ytCreated, loads: w.__ytLoads };
	});

test("切り抜きが変わってもプレーヤーは作り直さず、同じプレーヤーで次の動画を読み込む", async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.goto("/");
	await expect(page.getByText("切り抜き1", { exact: true })).toBeVisible();
	await expect.poll(async () => (await yt(page)).loads, { timeout: 15_000 }).toEqual(expect.arrayContaining(["vid1", "vid2", "vid3"]));
	expect((await yt(page)).created).toBe(1);
	// プレーヤーは1つだけ（見ていない切り抜きの音が残らない）
	await expect(page.locator(".fake-yt")).toHaveCount(1);
});

test("スクロールが動かなくても（裏のタブなど）、区間を流し終えたら次の動画へ進む", async ({ page }) => {
	await page.addInitScript(() => {
		Element.prototype.scrollIntoView = () => undefined;
	});
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.goto("/");
	await expect(page.getByText("切り抜き1", { exact: true })).toBeVisible();
	await expect.poll(async () => (await yt(page)).loads, { timeout: 15_000 }).toEqual(expect.arrayContaining(["vid1", "vid2", "vid3"]));
});

test("裏から戻ったとき、区間を過ぎていたらすぐ頭に戻す", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("cool:autoNext", "off"));
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.clock.install();
	await page.goto("/");
	await expect(page.getByText("切り抜き1", { exact: true })).toBeVisible();
	await expect.poll(() => page.evaluate(() => !!(window as unknown as YtWindow).__ytPlayer)).toBe(true);
	await page.clock.runFor(1_000);
	// タイマーが止まっている間に区間（10〜11秒）を大きく過ぎたことにする
	await page.evaluate(() => {
		(window as unknown as YtWindow).__ytPlayer.t = 40;
		document.dispatchEvent(new Event("visibilitychange"));
	});
	expect(await page.evaluate(() => (window as unknown as YtWindow).__ytPlayer.t)).toBe(10);
});
