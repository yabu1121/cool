import { expect, test } from "./fixtures";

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
