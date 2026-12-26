import { expect, test } from "./fixtures";

// Apple には、ヨルシカの3曲（1曲は cool で切り抜かれている）を返す
const itunes = async (page: import("@playwright/test").Page) => {
	await page.route(/itunes\.apple\.com\/(search|lookup)/, (r) => {
		const songs = [
			{ kind: "song", trackId: 1648876333, trackName: "ただ君に晴れ", artistId: 1250709916, artistName: "ヨルシカ", trackTimeMillis: 198000 },
			{ kind: "song", trackId: 91, trackName: "言って。", artistId: 1250709916, artistName: "ヨルシカ", trackTimeMillis: 240000 },
			{ kind: "song", trackId: 92, trackName: "春泥棒", artistId: 1250709916, artistName: "ヨルシカ", trackTimeMillis: 300000 },
		];
		return r.fulfill({
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: JSON.stringify({ resultCount: 3, results: songs }),
		});
	});
};

test("種類は札で絞り、もう一度押すと戻る。見出しが「○○の曲」になる", async ({ page }) => {
	await page.goto("/songs");
	const kinds = page.getByRole("group", { name: "種類で絞る" });
	const intro = kinds.getByRole("button", { name: /イントロ/ });
	await intro.click();
	await expect(page).toHaveURL(/kind=intro/);
	await expect(intro).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("heading", { name: /イントロの曲/ })).toBeVisible();
	await intro.click();
	await expect(page).not.toHaveURL(/kind=/);
	await expect(page.getByRole("heading", { name: /すべての曲/ })).toBeVisible();
});

test("打つと、アーティスト・cool で切り抜かれた曲・まだの曲の順に出て、まだの曲には「切り抜く」がある", async ({ page }) => {
	await itunes(page);
	await page.goto("/songs");
	await page.getByRole("searchbox").fill("ヨルシカ");
	const heads = page.locator(".ex-sec");
	await expect(heads).toHaveText(["アーティスト", "曲・cool で切り抜かれた", "曲・まだ切り抜かれていない"]);
	await expect(page.getByRole("link", { name: "春泥棒 を切り抜く" })).toHaveAttribute("href", "/songs/92/cut");
	await expect(page.getByText("曲の情報は Apple Music から")).toBeVisible();

	await page.getByRole("group", { name: "探すもの" }).getByRole("button", { name: "アーティスト" }).click();
	await expect(heads).toHaveText(["アーティスト"]);
});

test("アーティストを押すと、その人の曲の一覧（cool にある曲が先）が出て、戻れる", async ({ page }) => {
	await itunes(page);
	await page.goto("/songs");
	await page.getByRole("searchbox").fill("ヨルシカ");
	await page.getByRole("button", { name: /^ヨルシカ/ }).click();
	const artist = page.getByRole("region", { name: "ヨルシカ の曲" });
	await expect(artist.locator(".ex-sec")).toHaveText(["曲・cool で切り抜かれた", "曲・まだ切り抜かれていない"]);
	await expect(artist.getByText("ただ君に晴れ")).toBeVisible();
	await artist.getByRole("button", { name: "戻る" }).click();
	await expect(artist).toHaveCount(0);
});

test("YouTube のリンクを貼ると、どの曲かをチェックで選び、その曲の始まりから切り抜ける", async ({ page }) => {
	await page.route("**/api/resolve", (r) =>
		r.fulfill({
			json: {
				youtubeId: "-VKIqrvVOpo",
				start: 45,
				video: { title: "ただ君に晴れ (MUSIC VIDEO)", channel: "ヨルシカ" },
				query: "ただ君に晴れ",
				candidates: [
					{
						id: "1648876333",
						title: "ただ君に晴れ",
						artistId: "1250709916",
						artistName: "ヨルシカ",
						albumName: null,
						artworkUrl: null,
						storeUrl: null,
						durationMs: 198000,
					},
					{
						id: "92",
						title: "ただ君に晴れ（ライブ）",
						artistId: "1250709916",
						artistName: "ヨルシカ",
						albumName: null,
						artworkUrl: null,
						storeUrl: null,
						durationMs: 300000,
					},
				],
			},
		}),
	);
	await page.route("https://i.ytimg.com/**", (r) => r.abort());
	await page.goto("/songs");
	await page.getByRole("searchbox").fill("https://youtu.be/-VKIqrvVOpo?t=45");
	const choices = page.getByRole("radiogroup", { name: "どの曲ですか？" });
	await expect(choices.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
	await choices.getByRole("radio", { name: /ライブ/ }).click();
	await expect(choices.getByRole("radio", { name: /ライブ/ })).toHaveAttribute("aria-checked", "true");
	await expect(page.getByRole("button", { name: "この曲の 0:45 から切り抜く" })).toBeVisible();
	await expect(page.getByText("違うときは、曲名で探してください")).toBeVisible();
});
