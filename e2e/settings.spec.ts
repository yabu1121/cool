import { expect, test } from "./fixtures";

test("再生の設定：くり返しを2回にすると、区間を2回流してから次の切り抜きへ進む", async ({ page }) => {
	const moments = [1, 2].map((n) => ({
		id: 9400 + n,
		songId: `s${n}`,
		seconds: 10,
		endSeconds: 11,
		youtubeId: `v${n}`,
		kind: "intro",
		body: `くり返し${n}`,
		likes: 0,
		authorKey: null,
		createdAt: new Date().toISOString(),
		reactions: {},
		song: {
			id: `s${n}`,
			title: `曲${n}`,
			artistId: "a",
			artistName: "テスト",
			albumName: null,
			artworkUrl: null,
			storeUrl: null,
			durationMs: 200_000,
			youtubeId: `v${n}`,
		},
	}));
	await page.route("**/api/moments", (r) => r.fulfill({ json: { moments } }));
	await page.goto("/settings/play");
	await page.getByRole("radio", { name: "2回" }).click();
	await expect(page.getByRole("radio", { name: "2回" })).toHaveAttribute("aria-checked", "true");

	await page.goto("/");
	await expect(page.getByText("くり返し1", { exact: true }).first()).toBeVisible();
	// 1秒の区間を1回流したところ（1.3秒）ではまだ1枚目、2回流したあとで2枚目へ
	await page.waitForTimeout(1600);
	await expect(page.locator('.slide[data-index="0"]')).toBeInViewport({ ratio: 0.6 });
	await expect(page.locator('.slide[data-index="1"]')).toBeInViewport({ ratio: 0.6, timeout: 6000 });
});

test("ログインしていないと、アカウントにログインの案内が出る。通知はアプリで届くと書いてある", async ({ page }) => {
	await page.goto("/settings/account");
	await expect(page.getByRole("heading", { name: "アカウント" })).toBeVisible();
	await expect(page.getByText("ログインしなくても使えます")).toBeVisible();
	await page.goto("/settings/notify");
	await expect(page.getByText("通知はアプリで届きます")).toBeVisible();
});
