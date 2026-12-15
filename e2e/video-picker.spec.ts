import { expect, test } from "./fixtures";

// 動画が8本ある曲として返す（e2e の種には動画が1本しかないため）
const VIDS = ["公式", "ライブ", "歌ってみた", "弾き語り", "ピアノ", "ドラム", "ベース", "合唱"].map((t, i) => ({
	youtubeId: `vid${i}xxxxxxx`,
	title: `ただ君に晴れ ${t}`,
	channel: `チャンネル${i}`,
	seconds: 198,
	views: 1000 - i * 10,
	kind: i === 0 ? "official" : i === 1 ? "live" : "cover",
}));

test.beforeEach(async ({ page }) => {
	await page.route("**/api/songs/1648876333", async (r) => {
		const j = await (await r.fetch()).json();
		await r.fulfill({ json: { ...j, song: { ...j.song, youtubeId: null }, videos: VIDS } });
	});
	await page.route("https://i.ytimg.com/**", (r) => r.abort());
});

test("動画が2本以上なら、開いたときにどの動画で切り抜くかを選ぶ。5本と「もっと見る」で、全部の一覧に進んで戻れる", async ({ page }) => {
	await page.goto("/songs/1648876333");
	const picker = page.getByRole("region", { name: "動画を選ぶ" });
	await expect(picker.getByRole("heading", { name: "どの動画で切り抜く？" })).toBeVisible();
	await expect(picker.locator(".video-list .result")).toHaveCount(5);
	await expect(picker.getByRole("button", { name: "ほかの動画のリンクを貼る" })).toBeVisible();

	await picker.getByRole("button", { name: "もっと見る（8本）" }).click();
	await expect(picker.locator(".video-list .result")).toHaveCount(8);
	await expect(picker.getByRole("button", { name: "本家順" })).toHaveAttribute("aria-pressed", "true");
	await picker.getByRole("button", { name: "戻る" }).click();
	await expect(picker.locator(".video-list .result")).toHaveCount(5);

	await picker.locator(".video-list .result").nth(1).click();
	await expect(page).toHaveURL(/[?&]v=vid1/);
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
});
