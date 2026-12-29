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

test("tapping once picks 15 seconds from that moment and keeps playing", async ({ page }) => {
	const tap = await openAt(page, 100);
	await tap.click();
	const start = await startOf(page);
	expect(start).toBeGreaterThanOrEqual(100);
	expect(start).toBeLessThanOrEqual(102);
	await expect(length(page)).toHaveAttribute("aria-valuenow", "15");
	await expect(page.getByLabel("種類", { exact: true })).toHaveValue("vocal");
	const t = (await player(page)).t;
	expect(t).toBeGreaterThanOrEqual(start);
	expect(t).toBeLessThan(start + 5);
});

test("tapping near the end keeps the start and shortens the range", async ({ page }) => {
	const tap = await openAt(page, 100);
	const max = Number(await page.getByRole("slider", { name: "再生位置" }).first().getAttribute("aria-valuemax"));
	await page.evaluate((t) => {
		(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer.t = t;
	}, max - 10);
	await tap.click();
	const start = await startOf(page);
	expect(start).toBeGreaterThanOrEqual(max - 10);
	expect(start).toBeLessThanOrEqual(max - 8);
	await expect(length(page)).toHaveAttribute("aria-valuenow", String(max - start));
	await expect(page.getByRole("button", { name: "5秒長くする" })).toBeDisabled();
});

test("length buttons move only the end, between 5 and 60 seconds", async ({ page }) => {
	await (await openAt(page, 60)).click();
	const start = await startOf(page);
	const longer = page.getByRole("button", { name: "5秒長くする" });
	const shorter = page.getByRole("button", { name: "5秒短くする" });
	await longer.click();
	await expect(length(page)).toHaveAttribute("aria-valuenow", "20");
	for (let i = 0; i < 3; i++) await shorter.click();
	await expect(length(page)).toHaveAttribute("aria-valuenow", "5");
	await expect(shorter).toBeDisabled();
	for (let i = 0; i < 11; i++) await longer.click();
	await expect(length(page)).toHaveAttribute("aria-valuenow", "60");
	await expect(longer).toBeDisabled();
	expect(await startOf(page)).toBe(start);
});

test("changing the length plays from just before the new end", async ({ page }) => {
	await (await openAt(page, 100)).click();
	const start = await startOf(page);
	const expectNearEnd = async (end: number) => {
		const t = (await player(page)).t;
		expect(t).toBeGreaterThanOrEqual(end - 3);
		expect(t).toBeLessThan(end);
	};
	await page.getByRole("button", { name: "5秒長くする" }).click();
	await expectNearEnd(start + 20);
	await page.getByRole("button", { name: "5秒長くする" }).click();
	await expectNearEnd(start + 25);
	await page.getByRole("button", { name: "5秒短くする" }).click();
	await expectNearEnd(start + 20);
});

test("dragging the knobs on the dial plays from the side that moved", async ({ page }) => {
	await (await openAt(page, 100)).click();
	const start = await startOf(page);
	const knobs = page.locator(".trim-dial .knob");
	const dragKnob = async (index: number, dx: number, dy: number) => {
		const box = (await knobs.nth(index).boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + dx, y + dy, { steps: 4 });
		await page.mouse.up();
	};
	// 100秒あたりは円盤の下側なので、左へ動かすと後ろ、右へ動かすと前になる
	await dragKnob(1, -14, 0);
	const end = start + Number(await length(page).getAttribute("aria-valuenow"));
	expect(end).toBeGreaterThan(start + 15);
	expect(await startOf(page)).toBe(start);
	const afterEnd = (await player(page)).t;
	expect(afterEnd).toBeGreaterThanOrEqual(end - 3);
	expect(afterEnd).toBeLessThan(end);

	await dragKnob(0, 14, 0);
	const moved = await startOf(page);
	expect(moved).toBeLessThan(start);
	const afterStart = (await player(page)).t;
	expect(afterStart).toBeGreaterThanOrEqual(moved);
	expect(afterStart).toBeLessThan(moved + 2);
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
	await expect(page.getByRole("button", { name: "5秒長くする" })).toBeDisabled();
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

test("the song bar jumps anywhere in the song, and hides once a range is picked", async ({ page }) => {
	const tap = await openAt(page, 10);
	const bar = page.getByRole("slider", { name: "曲全体の再生位置" });
	const max = Number(await bar.getAttribute("aria-valuemax"));
	const box = (await bar.boundingBox())!;
	await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
	const t = (await player(page)).t;
	expect(t).toBeGreaterThanOrEqual(max * 0.8 - 2);
	expect(t).toBeLessThan(max * 0.8 + 3);
	await tap.click();
	await expect(bar).toHaveCount(0);
	await page.getByRole("button", { name: "聴き直す" }).click();
	await expect(bar).toBeVisible();
});
