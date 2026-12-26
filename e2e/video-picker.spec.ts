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
	await page.goto("/songs/1648876333/cut");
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

test("動画を変えるは、流したまま出すダイアログで選び直せる。今の動画に印が付く", async ({ page }, info) => {
	await page.goto("/songs/1648876333/cut?v=vid0xxxxxxx");
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
	if (info.project.name === "phone") {
		await page.getByRole("button", { name: "曲のメニュー" }).click();
		await page.getByRole("menuitem", { name: "動画を変える" }).click();
	} else {
		await page.getByRole("button", { name: "動画を変える" }).click();
	}
	const dialog = page.getByRole("dialog", { name: "切り抜く動画" });
	await expect(dialog).toBeVisible();
	await expect(dialog.locator(".video-list .result")).toHaveCount(3);
	await expect(dialog.locator('.result[aria-pressed="true"]')).toContainText("公式");
	// 流している動画はそのまま（ダイアログの後ろでプレーヤーが止まらない）
	await expect(page.getByRole("button", { name: "一時停止" })).toHaveCount(1);

	await dialog.getByRole("button", { name: "もっと見る（8本）" }).click();
	await dialog.getByRole("button", { name: /合唱/ }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page).toHaveURL(/[?&]v=vid7/);
});
