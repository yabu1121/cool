import { expect, test } from "./fixtures";

// PC の画面の大きさが変わっても、動画の下に置くものが切れたり、画面の外へ押し出されたりしない
const SIZES = [
	[900, 700],
	[1024, 700],
	[1200, 700],
	[1280, 640],
	[1440, 780],
	[1920, 960],
	[2560, 1300],
];

const SONG = "1648876333";
const moment = {
	id: 9101,
	songId: SONG,
	seconds: 64,
	endSeconds: 103,
	youtubeId: "vidaxxxxxxx",
	kind: "lyrics",
	body: "ここで空気が変わる",
	likes: 0,
	authorKey: null,
	createdAt: "2026-12-20T00:00:00.000Z",
	reactions: { cool: 1, shimiru: 0, agaru: 0, toriha: 0 },
};
const song = {
	id: SONG,
	title: "ただ君に晴れ",
	artistId: "1250709916",
	artistName: "ヨルシカ",
	albumName: null,
	artworkUrl: null,
	storeUrl: "https://music.apple.com/jp/",
	durationMs: 198971,
	youtubeId: "vidaxxxxxxx",
};

test.skip(({ viewport }) => (viewport?.width ?? 0) < 900, "PC だけ");

test("フィードは、どの大きさでも円盤のカードとボタンの行が切れない", async ({ page }) => {
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments: [{ ...moment, song }] } }));
	await page.goto("/");
	await expect(page.locator(".fd-card").first()).toBeVisible();
	for (const [width, height] of SIZES) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(
				() =>
					page.evaluate(() => {
						const card = document.querySelector(".fd-card")!;
						const row = document.querySelector(".fd-panel .fd-actions")!.getBoundingClientRect();
						const last = [...document.querySelectorAll(".fd-panel .fd-actions .fd-round")].slice(-1)[0].getBoundingClientRect();
						return { cut: card.scrollHeight > card.clientHeight + 1, out: last.right > row.right + 1 };
					}),
				{ message: `${width}x${height}` },
			)
			.toEqual({ cut: false, out: false });
	}
});

test("聴く画面は、どの大きさでも「この曲で切り抜く」までスクロールせずに見える", async ({ page }) => {
	await page.route(`**/api/songs/${SONG}`, (r) => r.fulfill({ json: { song, videos: [], moments: [moment], ownIds: [] } }));
	await page.goto(`/songs/${SONG}`);
	const cut = page.getByRole("link", { name: "この曲で切り抜く" });
	for (const [width, height] of SIZES) {
		await page.setViewportSize({ width, height });
		await expect(cut, `${width}x${height}`).toBeInViewport({ ratio: 1 });
		expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${width}x${height}`).toBeLessThanOrEqual(1);
	}
});
