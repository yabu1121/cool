import { mockMe } from "./collectionData";
import { expect, test } from "./fixtures";

const SONG = "1648876333";
const VIDEO = "vidaxxxxxxx";
const MOMENT = {
	id: 9001,
	songId: SONG,
	seconds: 6,
	endSeconds: 15,
	youtubeId: VIDEO,
	kind: "guitar",
	body: "",
	likes: 0,
	authorKey: null,
	createdAt: "2026-12-20T00:00:00.000Z",
	reactions: { cool: 1, shimiru: 0, agaru: 0, toriha: 0 },
};

type Page = import("@playwright/test").Page;

// 音つきの自動再生が止められると、音を消して流し、音を出すボタンが出る
const blockAutoplay = (page: Page) =>
	page.addInitScript(() => {
		(window as unknown as { __blockAutoplay: boolean }).__blockAutoplay = true;
	});

const mockSong = (page: Page) =>
	page.route(`**/api/songs/${SONG}`, async (r) => {
		const j = await (await r.fetch()).json();
		const videos = [{ youtubeId: VIDEO, title: VIDEO, channel: "テスト", seconds: 198, views: 1, kind: "official" }];
		await r.fulfill({ json: { ...j, song: { ...j.song, youtubeId: VIDEO }, videos, moments: [MOMENT], ownIds: [] } });
	});

// YouTube の決まりで、埋め込みの上には何も重ねられない。音を出すボタンは動画の外に置く
const expectOutside = async (page: Page) => {
	const button = page.getByRole("button", { name: "音を出す" });
	await expect(button).toBeVisible();
	await expect(page.locator(".fake-yt")).toBeVisible();
	const overlaps = async () => {
		const video = (await page.locator(".fake-yt").boundingBox())!;
		const box = (await button.boundingBox())!;
		return box.x < video.x + video.width && box.x + box.width > video.x && box.y < video.y + video.height && box.y + box.height > video.y;
	};
	await expect.poll(overlaps).toBe(false);
	// 本物のブラウザは、人が押したあとは音つきの再生を許す
	await page.evaluate(() => {
		(window as unknown as { __blockAutoplay: boolean }).__blockAutoplay = false;
	});
	await button.click();
	await expect(button).toHaveCount(0);
};

test("keeps the unmute button outside the player on the song page", async ({ page }) => {
	await blockAutoplay(page);
	await mockSong(page);
	await page.goto(`/songs/${SONG}`);
	await expectOutside(page);
});

test("keeps the unmute button outside the player on the clip page", async ({ page }) => {
	await blockAutoplay(page);
	await mockSong(page);
	await page.goto(`/songs/${SONG}/cut?v=${VIDEO}&t=6&e=15`);
	await expectOutside(page);
});

test("keeps the unmute button outside the player in the collection", async ({ page }) => {
	await blockAutoplay(page);
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("button", { name: "唱 をプレーヤーに乗せる" }).click();
	await expectOutside(page);
});
