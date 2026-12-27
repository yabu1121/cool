import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const notice = (id: number, read: boolean, kind: "reaction" | "ranking" | "admin" = "reaction") => ({
	id,
	kind,
	title: kind === "admin" ? `運営のお知らせ${id}` : `「設定の曲」0:10–0:20 に カッケー！ が付きました`,
	body: kind === "admin" ? "本文の全文です" : "",
	createdAt: new Date().toISOString(),
	read,
	momentId: kind === "admin" ? undefined : 9300 + id,
	song: { id: "1", title: "設定の曲", artworkUrl: null },
	seconds: 10,
	endSeconds: 20,
	reactions: { cool: 1, shimiru: 0, agaru: 0, toriha: 0 },
});

// 設定への入口（PC は左の帯、スマホは右上）
const menu = (page: Page) => page.locator(".settings-btn:visible").first();

test("初めて来たときだけ案内が出て、閉じると次は出ない。設定の使い方からは、使い方ガイドを開ける", async ({ page }) => {
	await page.addInitScript(() => {
		if (!sessionStorage.getItem("seen-once")) {
			localStorage.removeItem("cool:welcome-seen");
			sessionStorage.setItem("seen-once", "1");
		}
	});
	await page.goto("/songs");
	const dialog = page.getByRole("dialog", { name: "cool へようこそ" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText("聴きながら、2回タップ")).toBeVisible();
	await dialog.getByRole("button", { name: "はじめる" }).click();
	await expect(dialog).toHaveCount(0);

	await page.reload();
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await page.goto("/settings/help");
	await page.getByRole("button", { name: "使い方ガイドを見る" }).click();
	await expect(page.getByRole("dialog").getByRole("heading", { name: /次の曲/ })).toBeVisible();
});

test("未読のお知らせがあると入口に赤い点が付き、お知らせを全部読むと消える", async ({ page }) => {
	let unread = 2;
	await page.route(/\/api\/notices\/unread/, (r) => r.fulfill({ json: { unread } }));
	await page.route(/\/api\/notices\?/, (r) =>
		r.fulfill({
			json: {
				items: unread > 0 ? [notice(1, false), notice(2, false, "admin"), notice(3, true)] : [notice(1, true), notice(2, true, "admin"), notice(3, true)],
				unread,
			},
		}),
	);
	await page.route(/\/api\/notices\/read/, (r) => {
		unread = 0;
		return r.fulfill({ json: { ok: true, unread: 0 } });
	});
	await page.goto("/songs");
	await expect(menu(page)).toHaveAccessibleName(/未読のお知らせ 2件/);

	await menu(page).click();
	await expect(page).toHaveURL(/\/settings$/);
	await page
		.getByRole("navigation", { name: "設定の一覧" })
		.getByRole("link", { name: /^お知らせ/ })
		.click();
	await expect(page.getByRole("heading", { name: "お知らせ" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "新しい" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "前に見たもの" })).toBeVisible();

	// 運営からのお知らせは、押すとその場で本文が開く
	await page.getByRole("button", { name: /運営のお知らせ2/ }).click();
	await expect(page.getByText("本文の全文です")).toBeVisible();

	await page.getByRole("button", { name: "全部読んだ" }).click();
	await expect(page.getByRole("heading", { name: "新しい" })).toHaveCount(0);
	await page.goto("/songs");
	await expect(menu(page)).not.toHaveAccessibleName(/未読/);
});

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
	await expect(page.getByRole("link", { name: "iPhone アプリを入れる" })).toHaveAttribute("href", "https://apps.apple.com/jp/app/id6846746829");
	await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute("content", "app-id=6846746829");
});
