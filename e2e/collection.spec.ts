import { expect, test } from "./fixtures";
import { mockMe } from "./collectionData";

test("棚はジャケットを横に並べ、真ん中の1枚の曲名と反応の数を下に出す", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.getByRole("button", { name: "唱 をプレーヤーに乗せる" })).toBeVisible();
	await expect(page.getByText("Ado・反応 4")).toBeVisible();
	await expect(page.getByText("押してプレーヤーに乗せる")).toBeVisible();
	// 月の境目に仕切り札
	await expect(crate.locator(".crate-divider")).toHaveCount(2);
	// 前の「ログイン」と「…」はない
	await expect(page.getByRole("button", { name: "その他" })).toHaveCount(0);
	await expect(page.getByRole("button", { name: /ログイン/ })).toHaveCount(0);
	// となりの1枚を押すと、真ん中に来る
	await crate.getByRole("button", { name: "ライラック を見る" }).click();
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
	await expect(page.getByText("Mrs. GREEN APPLE・反応 1")).toBeVisible();
});

test("PC は ←→ キーで棚をめくる", async ({ page, isMobile }) => {
	test.skip(isMobile, "キーは PC だけ");
	await mockMe(page);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.getByRole("button", { name: "唱 をプレーヤーに乗せる" })).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowRight");
	await expect(crate.getByRole("button", { name: "夜に駆ける をプレーヤーに乗せる" })).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
});

test("押すとプレーヤーに乗り、アームが降りて、収録曲の A1 から流れる。行を押すとその区間へ、棚に戻すで止まる", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("button", { name: "唱 をプレーヤーに乗せる" }).click();
	const tracks = page.getByRole("list", { name: "収録曲" });
	await expect(tracks.getByRole("button")).toHaveCount(4);
	await expect(tracks.getByRole("button").first()).toHaveAttribute("aria-current", "true");
	await expect(tracks.getByRole("button").first()).toHaveAccessibleName(/^A1 0:30 から 0:50/);
	await expect(page.locator(".arm-swing.down")).toHaveCount(1);
	// YouTube の埋め込みは見えるところに、200×200 より大きく出す
	const video = page.locator(".col-video");
	await expect(video).toBeVisible();
	const box = await video.boundingBox();
	expect(box?.width).toBeGreaterThanOrEqual(200);
	expect(box?.height).toBeGreaterThanOrEqual(200);
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer?: { t: number } }).__ytPlayer?.t ?? -1)).toBeGreaterThanOrEqual(30);
	await expect(page.locator(".deck-spin.spinning")).toHaveCount(1);

	await tracks.getByRole("button", { name: /^B1 / }).click();
	await expect(tracks.getByRole("button", { name: /^B1 / })).toHaveAttribute("aria-current", "true");
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t)).toBeGreaterThanOrEqual(124);

	// 盤を押すと止まる
	await page.getByRole("button", { name: "止める" }).click();
	await expect(page.getByRole("button", { name: "流す" })).toBeVisible();
	await expect(page.locator(".deck-spin.spinning")).toHaveCount(0);

	await page.getByRole("button", { name: "棚に戻す" }).click();
	await expect(page.getByRole("group", { name: "棚" }).getByRole("button", { name: "唱 をプレーヤーに乗せる" })).toBeVisible();
	await expect(page.locator(".arm-swing.down")).toHaveCount(0);
	await expect(page.locator(".fake-yt")).toHaveCount(0);
});

test("区間の終わりまで流れたら、次の収録曲へ進む", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("button", { name: "唱 をプレーヤーに乗せる" }).click();
	const tracks = page.getByRole("list", { name: "収録曲" });
	await expect(tracks.getByRole("button").first()).toHaveAttribute("aria-current", "true");
	// プレーヤーが流れ始めてから、区間の終わりまで進める
	await expect.poll(() => page.evaluate(() => (window as unknown as { __ytPlayer?: { state: number } }).__ytPlayer?.state ?? -1)).toBe(1);
	await page.evaluate(() => {
		(window as unknown as { __ytPlayer: { t: number } }).__ytPlayer.t = 50.5;
	});
	await expect(tracks.getByRole("button", { name: /^A2 / })).toHaveAttribute("aria-current", "true");
});

test("切り抜いたに切り替えると、自分の盤に MY CUT の付箋が付く", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("tab", { name: "切り抜いた" }).click();
	await expect(page).toHaveURL(/tab=mine/);
	await expect(page.getByRole("group", { name: "棚" }).getByText("MY CUT")).toHaveCount(3);
	await expect(page.getByText("YOASOBI・反応 6")).toBeVisible();
});

test("まだないときは、空の枠と「フィードへ」。ログインしていなければ上にログインのカード", async ({ page }) => {
	await mockMe(page, { empty: true });
	await page.goto("/me");
	await expect(page.getByText("まだ棚は空っぽです")).toBeVisible();
	await expect(page.getByRole("link", { name: "フィードへ" })).toHaveAttribute("href", "/");
	await expect(page.getByRole("region", { name: "ログイン" })).toBeVisible();
	// 何も乗っていないプレーヤーは、cool のロゴの円盤が回る
	await expect(page.locator(".deck-logo")).toBeVisible();
});

test("ログインしていれば、ログインのカードは出さない", async ({ page }) => {
	await mockMe(page, { empty: true, user: true });
	await page.goto("/me");
	await expect(page.getByText("まだ棚は空っぽです")).toBeVisible();
	await expect(page.getByRole("region", { name: "ログイン" })).toHaveCount(0);
});

test("動きを減らす設定では、回転・3D を止める", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await mockMe(page);
	await page.goto("/me");
	const next = page.getByRole("button", { name: "ライラック を見る" });
	await expect(next).toBeVisible();
	expect(await next.evaluate((el) => el.style.transform)).toContain("rotateY(0");
	expect(await page.locator(".deck-logo").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
	await page.getByRole("button", { name: "唱 をプレーヤーに乗せる" }).click();
	await expect(page.getByRole("list", { name: "収録曲" })).toBeVisible();
	await expect(page.locator(".deck-spin.spinning")).toHaveCount(0);
});

test("見せ方を棚に切り替えると、月ごとの棚板に並ぶ。押すとプレーヤーに切り替わって乗る", async ({ page, isMobile }) => {
	await mockMe(page);
	await page.goto("/me");
	const views = page.getByRole("group", { name: "見せ方" });
	await expect(views.getByRole("button", { name: "プレーヤー" })).toHaveAttribute("aria-pressed", "true");
	await views.getByRole("button", { name: "棚" }).click();
	await expect(page).toHaveURL(/view=shelf/);
	const dec = page.getByRole("region", { name: /^\d+月$/ }).first();
	await expect(dec.getByRole("heading")).toContainText("5枚");
	// スマホは1段4枚、PC は1段8枚
	await expect(dec.locator(".wall-row")).toHaveCount(isMobile ? 2 : 1);
	await expect(dec.locator(".wall-row").first().locator(".wall-item")).toHaveCount(isMobile ? 4 : 5);
	// 数はジャケットの外に
	await expect(dec.getByText("×4")).toBeVisible();
	await dec.getByRole("button", { name: /^ライラック .*をプレーヤーに乗せる$/ }).click();
	await expect(page).not.toHaveURL(/view=shelf/);
	await expect(page.getByRole("heading", { name: "ライラック" })).toBeVisible();
	await expect(page.getByRole("list", { name: "収録曲" }).getByRole("button")).toHaveCount(1);
	await expect(page.locator(".arm-swing.down")).toHaveCount(1);
});

test("棚の見せ方でも、動きを減らす設定ではばねで立たせない", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await mockMe(page);
	await page.goto("/me?view=shelf");
	await expect(page.locator(".wall-item").first()).toBeVisible();
	expect(
		await page
			.locator(".wall-item")
			.first()
			.evaluate((el) => getComputedStyle(el).animationName),
	).toBe("none");
});

test("盤は流れているあいだ毎フレーム回り、止めるとその角度のまま止まる", async ({ page }) => {
	await mockMe(page);
	await page.goto("/me");
	await page.getByRole("button", { name: "唱 をプレーヤーに乗せる" }).click();
	await expect(page.locator(".deck-spin.spinning")).toHaveCount(1);
	const spin = page.locator(".deck-spin");
	const sample = () =>
		spin.evaluate(async (el) => {
			const out: string[] = [];
			for (let i = 0; i < 8; i++) {
				await new Promise((r) => setTimeout(r, 40));
				out.push((el as HTMLElement).style.transform);
			}
			return out;
		});
	expect(new Set(await sample()).size).toBeGreaterThanOrEqual(6);
	await page.waitForTimeout(1300);
	await page.getByRole("button", { name: "止める" }).click();
	await expect(page.locator(".deck-spin.spinning")).toHaveCount(0);
	const still = await sample();
	expect(new Set(still).size).toBe(1);
	expect(still[0]).not.toBe("rotate(0deg)");
});
