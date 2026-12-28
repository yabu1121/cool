import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

type FakePlayer = { t: number; state: number };

const player = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer }) as FakePlayer);

// 曲を開いて、決めた秒まで送る
const openAt = async (page: Page, seconds: number) => {
	await page.goto("/songs/1648876333/cut");
	const tap = page.getByRole("button", { name: "今のとこ！" });
	const picker = page.getByRole("region", { name: "動画を選ぶ" });
	await expect(tap.or(picker)).toBeVisible();
	if (await picker.isVisible()) await page.locator(".video-list .result").first().click();
	await expect(tap).toBeVisible();
	await page.evaluate((t) => {
		(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer.t = t;
	}, seconds);
	return tap;
};

const place = (page: Page) => page.getByRole("slider", { name: "切り抜く場所" });
const length = (page: Page) => page.getByRole("slider", { name: "長さ" });
const startOf = async (page: Page) => Number(await place(page).getAttribute("aria-valuenow"));

const dragBy = async (page: Page, x: number, y: number, dx: number) => {
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y);
	await page.mouse.move(x + dx, y);
	await page.mouse.up();
};

test("tapping once picks the 15 seconds just heard and loops them", async ({ page }) => {
	const tap = await openAt(page, 100);
	await tap.click();
	const start = await startOf(page);
	expect(start).toBeGreaterThanOrEqual(85);
	expect(start).toBeLessThanOrEqual(87);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "15");
	await expect(page.getByLabel("種類", { exact: true })).toHaveValue("vocal");
	await expect.poll(async () => (await player(page)).t).toBeLessThan(start + 5);
});

test("tapping near the beginning keeps the full length from 0:00", async ({ page }) => {
	const tap = await openAt(page, 3);
	await tap.click();
	expect(await startOf(page)).toBe(0);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "15");
});

test("5 second buttons shift the range without changing its length", async ({ page }) => {
	await (await openAt(page, 100)).click();
	const start = await startOf(page);
	await page.getByRole("button", { name: "5秒前にずらす" }).click();
	expect(await startOf(page)).toBe(start - 5);
	await page.getByRole("button", { name: "5秒後ろにずらす" }).click();
	await page.getByRole("button", { name: "5秒後ろにずらす" }).click();
	expect(await startOf(page)).toBe(start + 5);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "15");
	await expect.poll(async () => (await player(page)).t).toBeGreaterThanOrEqual(start + 5);
});

test("the range stops at the end of the song", async ({ page }) => {
	await (await openAt(page, 180)).click();
	for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "5秒後ろにずらす" }).click();
	const max = Number(await place(page).getAttribute("aria-valuemax"));
	expect(await startOf(page)).toBe(max - 15);
	await page.getByRole("button", { name: "60秒" }).click();
	expect(await startOf(page)).toBe(max - 60);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "60");
});

test("dragging the sky moves the range and dragging its end changes the length", async ({ page }) => {
	await (await openAt(page, 45)).click();
	const start = await startOf(page);
	const box = (await place(page).boundingBox())!;
	// 15秒が 156px なので、右へ 52px で5秒前
	await dragBy(page, box.x + box.width / 2, box.y + 20, 52);
	expect(await startOf(page)).toBe(start - 5);

	const knob = (await length(page).boundingBox())!;
	await dragBy(page, knob.x + knob.width / 2, knob.y + knob.height / 2, 52);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "20");
	expect(await startOf(page)).toBe(start - 5);
	// 終わりだけを直したら、終わりの少し前から流して確かめられる
	expect((await player(page)).t).toBeGreaterThanOrEqual(start + 11);
});

test("tapping a cloud jumps to the part someone clipped", async ({ page }) => {
	await openAt(page, 70);
	await page.getByRole("button", { name: "一時停止" }).click();
	const cloud = page.locator(".sky-cloud").first();
	await expect(cloud).toBeVisible();
	const box = (await cloud.boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	const starts = await page.request
		.get("/api/songs/1648876333")
		.then(async (r) => ((await r.json()) as { moments: { seconds: number }[] }).moments.map((m) => m.seconds));
	const t = (await player(page)).t;
	expect(starts.some((s) => t >= s && t - s < 2)).toBe(true);
});

test("arrow keys adjust the start and the length by one second", async ({ page }) => {
	await (await openAt(page, 100)).click();
	const start = await startOf(page);
	await place(page).press("ArrowRight");
	expect(await startOf(page)).toBe(start + 1);
	await length(page).press("ArrowLeft");
	await expect(length(page)).toHaveAttribute("aria-valuenow", "14");
	expect(await startOf(page)).toBe(start + 1);
});

test("listening again drops the range and plays on from its end", async ({ page }) => {
	await (await openAt(page, 100)).click();
	const start = await startOf(page);
	await page.getByRole("button", { name: "聴き直す" }).click();
	await expect(page.getByRole("button", { name: "今のとこ！" })).toBeVisible();
	expect((await player(page)).t).toBeGreaterThanOrEqual(start + 15);
});

test("space picks the range on a computer", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop", "desktop only");
	await openAt(page, 100);
	await page.locator("body").press("Space");
	await expect(place(page)).toBeVisible();
});

test("when autoplay is blocked, the first press starts the song instead of picking", async ({ page }) => {
	await page.addInitScript(() => {
		(window as unknown as { __blockAutoplay: string }).__blockAutoplay = "always";
	});
	await page.goto("/songs/1648876333/cut");
	const begin = page.getByRole("button", { name: "再生して始める" });
	const picker = page.getByRole("region", { name: "動画を選ぶ" });
	await expect(begin.or(picker)).toBeVisible();
	if (await picker.isVisible()) await page.locator(".video-list .result").first().click();
	await expect(begin).toBeVisible();
	await page.waitForTimeout(500);
	await page.evaluate(() => {
		(window as unknown as { __blockAutoplay: string }).__blockAutoplay = "";
	});
	await begin.click();
	await expect(page.getByRole("button", { name: "今のとこ！" })).toBeVisible();
	await expect(place(page)).toHaveCount(0);
});

test("picking and posting fit on small phones without scrolling", async ({ page }, info) => {
	test.skip(info.project.name !== "phone", "phone only");
	// iPhone の Safari で、上下にバーが出ているときの高さ
	await page.setViewportSize({ width: 390, height: 664 });
	const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
	const tap = await openAt(page, 100);
	expect(await fits()).toBe(true);
	await tap.click();
	const cut = page.getByRole("button", { name: "切り抜く", exact: true });
	await expect(cut).toBeInViewport({ ratio: 1 });
	expect(await fits()).toBe(true);
	await page.getByRole("checkbox", { name: /利用規約/ }).check();
	await cut.click();
	await expect(page.getByRole("link", { name: "フィードで見る" })).toBeInViewport({ ratio: 1 });
	expect(await fits()).toBe(true);
	// 後のテストに残さないよう、投稿を取り消す
	await page.getByRole("button", { name: "取り消して直す" }).click();
	await expect(cut).toBeVisible();
});
