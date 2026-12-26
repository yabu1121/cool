import { expect, test } from "./fixtures";

const openSong = async (page: import("@playwright/test").Page) => {
	await page.goto("/songs/1648876333/cut");
	const time = page.getByRole("textbox", { name: "時間" });
	await expect(time.or(page.getByRole("region", { name: "動画を選ぶ" }))).toBeVisible();
	if (!(await time.isVisible())) await page.locator(".video-list .result").first().click();
	// プレーヤーの準備ができて流れ始めるまで待つ
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
	return time;
};

test("「ここから」のあとは始まりより前に戻せず、終わりが始まりより前の区間はできない", async ({ page }) => {
	await openSong(page);
	const bar = page.getByRole("slider", { name: "再生位置" });
	// 少し進めてから「ここから」
	const box = (await bar.boundingBox())!;
	await bar.click({ position: { x: box.width * 0.5, y: box.height / 2 } });
	await page.waitForTimeout(800);
	await page.getByRole("button", { name: "ここから" }).click();
	const from = Number(await bar.getAttribute("aria-valuenow"));

	// 始まりより前（曲の頭）を押しても、始まりより前には行かない
	await expect(page.locator(".scrub-block").first()).toBeVisible();
	// 区間を作っている間は、ほかの人の切り抜きをバーに出さない
	await expect(page.locator(".scrub-mark")).toHaveCount(0);
	// なぞっている間も、塞いだところには入らない
	await bar.evaluate((el) => el.scrollIntoView({ block: "center" }));
	const at = (await bar.boundingBox())!;
	await page.mouse.move(at.x + 2, at.y + at.height / 2);
	await page.mouse.down();
	const bubble = page.locator(".scrub-bubble");
	await expect(bubble).toBeVisible();
	// 塞いだところを押さえている間は、それより前は選べないことを出す
	await expect(bubble).toContainText("より前は選べません");
	const [bm, bs] = ((await bubble.textContent()) ?? "0:00").replace(/ .*/, "").split(":").map(Number);
	expect(bm * 60 + bs).toBeGreaterThanOrEqual(from - 2);
	await page.mouse.up();
	await expect(page.getByText("より前は選べません")).toHaveCount(0);
	await bar.click({ position: { x: 2, y: box.height / 2 }, force: true });
	await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(from - 1);

	await page.getByRole("button", { name: "ここまで" }).click();
	const start = page.getByRole("group", { name: "始まり" }).locator(".nudge-time");
	const end = page.getByRole("group", { name: "終わり" }).locator(".nudge-time");
	const sec = (s: string | null) => {
		const [m, x] = (s ?? "0:00").split(":").map(Number);
		return m * 60 + x;
	};
	expect(sec(await end.textContent())).toBeGreaterThan(sec(await start.textContent()));
});

test("区間の±は、0:00より前や1秒未満にはできない", async ({ page }) => {
	const time = await openSong(page);
	await time.fill("0:00");
	await page.getByRole("button", { name: "決める" }).click();
	await expect(page.getByRole("button", { name: "始まり −1秒" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "始まり +1秒" })).toBeEnabled();
});

test("「ここから」から60秒より先も選べず、そのことを出す", async ({ page }) => {
	await openSong(page);
	const bar = page.getByRole("slider", { name: "再生位置" });
	const box = (await bar.boundingBox())!;
	await bar.click({ position: { x: box.width * 0.2, y: box.height / 2 } });
	await page.waitForTimeout(800);
	await page.getByRole("button", { name: "ここから" }).click();
	await expect(page.locator(".scrub-block")).toHaveCount(2);

	await bar.evaluate((el) => el.scrollIntoView({ block: "center" }));
	const at = (await bar.boundingBox())!;
	await page.mouse.move(at.x + at.width - 2, at.y + at.height / 2);
	await page.mouse.down();
	await expect(page.locator(".scrub-bubble")).toContainText("より後は選べません");
	await page.mouse.up();
	await expect(page.getByText("より後は選べません")).toHaveCount(0);
});

test("レコードの外周をぐるっとなぞっても、選べないところを抜けて反対側へ行かない", async ({ page }) => {
	await openSong(page);
	const bar = page.getByRole("slider", { name: "再生位置" });
	const box = (await bar.boundingBox())!;
	await bar.click({ position: { x: box.width * 0.3, y: box.height / 2 } });
	await page.waitForTimeout(600);
	await page.getByRole("button", { name: "ここから" }).click();
	const from = Number(await bar.getAttribute("aria-valuenow"));
	await expect(page.locator(".dial-block").first()).toBeVisible();

	const dial = page.locator(".trim-dial svg");
	await dial.evaluate((el) => el.scrollIntoView({ block: "center" }));
	const d = (await dial.boundingBox())!;
	const cx = d.x + d.width / 2;
	const cy = d.y + d.height / 2;
	const r = d.width * 0.44;
	const pt = (deg: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)] as const;
	await page.mouse.move(...pt(120));
	await page.mouse.down();
	for (let a = 120; a <= 420; a += 10) await page.mouse.move(...pt(a % 360));
	await page.mouse.up();

	// 1周以上回しても、「ここから」から60秒の手前で止まり、区間はまだ決まらない
	const at = Number(await bar.getAttribute("aria-valuenow"));
	expect(at).toBeGreaterThan(from);
	expect(at).toBeLessThanOrEqual(from + 60);
	await expect(page.getByRole("button", { name: "ここまで" })).toBeVisible();
});
