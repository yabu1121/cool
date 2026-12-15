import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { mockMe, mockShelves } from "./collectionData";

const UTA = "1704093812"; // 唱
const LILAC = "1739088799"; // ライラック

const openShelfView = async (page: Page) => {
	await page.goto("/me?view=shelf");
	await expect(page.getByRole("region", { name: "自分の棚" })).toBeVisible();
};

const jacket = (where: Locator, title: string) => where.getByRole("button", { name: new RegExp(`^${title} .*をプレーヤーに乗せる$`) });

// PC：マウスで引いて置く
const mouseDrag = async (page: Page, from: Locator, to: Locator, toX = 0.5) => {
	const a = (await from.boundingBox())!;
	const b = (await to.boundingBox())!;
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
	await page.mouse.move(b.x + b.width * toX, b.y + b.height / 2, { steps: 12 });
	await page.waitForTimeout(80);
	await page.mouse.up();
};

// スマホ：長押ししてから動かして置く
const touchDrag = async (page: Page, from: Locator, to: Locator) => {
	const a = (await from.boundingBox())!;
	const b = (await to.boundingBox())!;
	const cdp = await page.context().newCDPSession(page);
	const pt = (x: number, y: number) => [{ x, y, id: 1 }];
	await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(a.x + a.width / 2, a.y + a.height / 2) });
	await page.waitForTimeout(500);
	for (let i = 1; i <= 12; i++) {
		const x = a.x + a.width / 2 + ((b.x + b.width / 2 - (a.x + a.width / 2)) * i) / 12;
		const y = a.y + a.height / 2 + ((b.y + b.height / 2 - (a.y + a.height / 2)) * i) / 12;
		await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x, y) });
		await page.waitForTimeout(16);
	}
	await page.waitForTimeout(80);
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};

test("ログインしていないときは、自分の棚の代わりにログインの案内を出す", async ({ page }) => {
	await mockMe(page);
	await openShelfView(page);
	await expect(page.getByText("ログインすると、自分の棚を作れます")).toBeVisible();
	await expect(page.getByRole("button", { name: "棚を作る" })).toHaveCount(0);
});

test("「＋ 棚を作る」で名前を付けた棚を足せる", async ({ page }) => {
	await mockMe(page, { user: true });
	const api = await mockShelves(page);
	await openShelfView(page);
	await page.getByRole("button", { name: "棚を作る" }).click();
	await page.getByRole("textbox", { name: "新しい棚の名前" }).fill("ドライブ用");
	await page.getByRole("button", { name: "作る" }).click();
	const shelf = page.getByRole("region", { name: "ドライブ用" });
	await expect(shelf).toBeVisible();
	await expect(shelf.getByText("0枚")).toBeVisible();
	expect(api.shelves.map((s) => s.name)).toEqual(["ドライブ用"]);
});

test("月の棚のジャケットを自分の棚へ置くと、月の棚にも残る（PC はマウス、スマホは長押し）", async ({ page, isMobile }) => {
	await mockMe(page, { user: true });
	const api = await mockShelves(page, [{ name: "ドライブ用", songIds: [] }]);
	await openShelfView(page);
	const month = page.getByRole("region", { name: /^\d+月$/ }).first();
	const shelf = page.getByRole("region", { name: "ドライブ用" });
	if (isMobile) await touchDrag(page, jacket(month, "唱"), shelf);
	else await mouseDrag(page, jacket(month, "唱"), shelf);
	await expect(jacket(shelf, "唱")).toBeVisible();
	await expect(jacket(month, "唱")).toBeVisible();
	expect(api.puts).toEqual([{ id: api.shelves[0].id, songIds: [UTA] }]);
});

test("スマホは、長押しせずになぞったときはスクロールのままで、持ち上げない", async ({ page, isMobile }) => {
	test.skip(!isMobile, "スマホだけ");
	await mockMe(page, { user: true });
	const api = await mockShelves(page, [{ name: "ドライブ用", songIds: [] }]);
	await openShelfView(page);
	const month = page.getByRole("region", { name: /^\d+月$/ }).first();
	const a = (await jacket(month, "唱").boundingBox())!;
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x + 20, y: a.y + 20, id: 1 }] });
	for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + 20, y: a.y + 20 - i * 30, id: 1 }] });
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await page.waitForTimeout(300);
	await expect(page.locator(".wall-ghost")).toHaveCount(0);
	expect(api.puts).toEqual([]);
});

test("自分の棚の中で並べ替え、「外す」へ持っていくと棚から外す", async ({ page, isMobile }) => {
	test.skip(isMobile, "PC のマウスで確かめる（長押しは上のテスト）");
	await mockMe(page, { user: true });
	const api = await mockShelves(page, [{ name: "ドライブ用", songIds: [UTA, LILAC] }]);
	await openShelfView(page);
	const shelf = page.getByRole("region", { name: "ドライブ用" });
	await expect(shelf.getByText("2枚")).toBeVisible();
	// 唱をライラックの右へ
	await mouseDrag(page, jacket(shelf, "唱"), jacket(shelf, "ライラック"), 0.9);
	await expect.poll(() => api.puts.at(-1)?.songIds).toEqual([LILAC, UTA]);
	// 持ち上げているあいだだけ「外す」が出る
	const from = jacket(shelf, "ライラック");
	const a = (await from.boundingBox())!;
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 20, { steps: 3 });
	const remove = page.getByText("ここで離すと、棚から外す");
	await expect(remove).toBeVisible();
	const r = (await remove.boundingBox())!;
	await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 12 });
	await page.waitForTimeout(80);
	await page.mouse.up();
	await expect.poll(() => api.puts.at(-1)?.songIds).toEqual([UTA]);
	await expect(remove).toHaveCount(0);
});

test("見出しの「…」から、棚の名前を変えたり消したりできる", async ({ page }) => {
	await mockMe(page, { user: true });
	const api = await mockShelves(page, [{ name: "ドライブ用", songIds: [UTA] }]);
	await openShelfView(page);
	await page.getByRole("button", { name: "ドライブ用 のメニュー" }).click();
	await page.getByRole("menuitem", { name: "名前を変える" }).click();
	const input = page.getByRole("textbox", { name: "棚の名前" });
	await input.fill("夜の散歩");
	await page.getByRole("button", { name: "変える" }).click();
	await expect(page.getByRole("region", { name: "夜の散歩" })).toBeVisible();
	await page.getByRole("button", { name: "夜の散歩 のメニュー" }).click();
	await page.getByRole("menuitem", { name: "棚を消す" }).click();
	await expect(page.getByText("中の盤は、月の棚に残ります")).toBeVisible();
	await page.getByRole("menuitem", { name: "消す" }).click();
	await expect(page.getByRole("region", { name: "夜の散歩" })).toHaveCount(0);
	expect(api.shelves).toEqual([]);
});

test("プレーヤーの見せ方の棚でも、自分の棚は棚の名前の黄色い札で区切る", async ({ page }) => {
	await mockMe(page, { user: true });
	await mockShelves(page, [{ name: "ドライブ用", songIds: [LILAC] }]);
	await page.goto("/me");
	const crate = page.getByRole("group", { name: "棚" });
	await expect(crate.locator(".crate-divider.shelf")).toHaveText("ドライブ用");
	// 自分の棚の盤が先に並ぶ
	await expect(crate.getByRole("button", { name: "ライラック をプレーヤーに乗せる" })).toBeVisible();
});
