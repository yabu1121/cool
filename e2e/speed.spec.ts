import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";

const song = (n: number) => ({
	id: `${9100 + n}`,
	title: `速さの曲${n}`,
	artistId: "1",
	artistName: "テスト",
	albumName: null,
	artworkUrl: null,
	storeUrl: null,
	durationMs: 200_000,
	youtubeId: `vid${n}`,
});

const moment = (n: number) => ({
	id: 9100 + n,
	songId: song(n).id,
	seconds: 10,
	endSeconds: 20,
	youtubeId: `vid${n}`,
	kind: "intro",
	body: `速さの切り抜き${n}`,
	likes: 0,
	authorKey: null,
	createdAt: new Date().toISOString(),
	reactions: { cool: 0, shimiru: 0, agaru: 0, toriha: 0 },
});

const feed = [1, 2, 3].map((n) => ({ ...moment(n), song: song(n) }));
const summaries = [1, 2, 3].map((n) => ({ song: song(n), total: 1, score: 1, kinds: { intro: 1 }, top: moment(n), marks: [] }));

// 2回目からの返事は、release() を呼ぶまで止めておく（手元の分だけで出ているかを確かめるため）
const holdAfterFirst = (page: Page, url: string | RegExp, json: unknown) => {
	let calls = 0;
	const held: Route[] = [];
	void page.route(url, (r) => {
		calls += 1;
		if (calls === 1) return r.fulfill({ json });
		held.push(r);
	});
	return {
		calls: () => calls,
		release: () => Promise.all(held.splice(0).map((r) => r.fulfill({ json }))),
	};
};

const menu = (page: Page, name: string) => page.locator('nav[aria-label="メニュー"] a:visible', { hasText: name });

test("前に開いた一覧は、ほかのページから戻ると通信を待たずに出て、裏で読み直す", async ({ page }) => {
	const songs = holdAfterFirst(page, /\/api\/songs\?sort=new/, { songs: summaries });
	await page.route(/\/api\/songs\?sort=popular/, (r) => r.fulfill({ json: { songs: summaries } }));
	await page.goto("/songs");
	await expect(page.getByText("速さの曲1")).toBeVisible();

	await menu(page, "ランキング").click();
	await expect(page).toHaveURL(/\/ranking/);
	await menu(page, "曲を探す").click();
	// 読み直しの返事はまだ止めているが、一覧は出ている
	await expect(page.getByText("速さの曲1")).toBeVisible();
	await expect(page.getByText("読み込み中…")).toHaveCount(0);
	await expect.poll(songs.calls).toBe(2);
	await songs.release();
});

test("フィードで見ていた切り抜きは、ほかのページから戻るとそこから続く", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("cool:autoNext", "off"));
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: feed } }));
	await page.goto("/");
	await expect(page.getByText("速さの切り抜き1", { exact: true })).toBeVisible();
	// スマホは上になぞり、PC は「次の切り抜き」か ↓キーで進む。どちらでも効く ↓キーで2つ進める
	await page.keyboard.press("ArrowDown");
	await expect(page.locator('.slide[data-index="1"]')).toBeInViewport({ ratio: 0.6 });
	await page.keyboard.press("ArrowDown");
	await expect(page.locator('.slide[data-index="2"]')).toBeInViewport({ ratio: 0.6 });

	await menu(page, "曲を探す").click();
	await expect(page).toHaveURL(/\/songs$/);
	await menu(page, "フィード").click();
	await expect(page.locator('.slide[data-index="2"]')).toBeInViewport({ ratio: 0.6 });
	await expect(page.locator('.slide[data-index="0"]')).not.toBeInViewport();
});

test("一覧から曲を開くと、動画と切り抜きが届く前に曲名と長さのレコードが出る", async ({ page }) => {
	await page.route(/\/api\/songs\?sort=/, (r) => r.fulfill({ json: { songs: summaries } }));
	const detail: Route[] = [];
	await page.route(`**/api/songs/${song(2).id}`, (r) => {
		detail.push(r);
	});
	await page.goto("/songs");
	await page.getByText("速さの曲2").click();

	await expect(page.getByRole("heading", { name: "速さの曲2" })).toBeVisible();
	await expect(page.getByText("動画を読み込み中…")).toBeVisible();
	await expect.poll(() => detail.length).toBeGreaterThan(0);

	await Promise.all(
		detail.map((r) =>
			r.fulfill({
				json: {
					song: song(2),
					videos: [{ youtubeId: "vid2", title: "速さの曲2", channel: "テスト", seconds: 200, views: 1, kind: "official" }],
					moments: [moment(2)],
					ownIds: [],
				},
			}),
		),
	);
	await expect(page.getByText("動画を読み込み中…")).toHaveCount(0);
	// スマホは、この曲の切り抜きを上のボタンからシートで出す
	const sheet = page.getByRole("button", { name: /この曲の切り抜き/ });
	if (await sheet.isVisible()) await sheet.click();
	await expect(page.getByText("速さの切り抜き2")).toBeVisible();
});
