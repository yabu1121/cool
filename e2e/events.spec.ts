import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";

type Sent = { deviceId: string; events: { name: string; momentId?: number; detail?: string }[] };

// 自動操作のブラウザは記録を送らないので、人が開いたときと同じ状態にする
const asHuman = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));

const sentEvents = (req: Request) => (req.postDataJSON() as Sent).events;

test("フィードを開くと、来たことと見た切り抜きが記録に送られる", async ({ page }) => {
	await asHuman(page);
	// ためた記録は10秒ごとにまとめて送られる
	const sent = page.waitForRequest((r) => r.url().endsWith("/api/events") && r.method() === "POST", { timeout: 20_000 });
	await page.goto("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	const events = sentEvents(await sent);
	expect(events).toContainEqual(expect.objectContaining({ name: "visit", detail: "feed" }));
	expect(events.find((e) => e.name === "feed_view")?.momentId).toBeGreaterThan(0);
});

test("?notrack を付けて開いた端末は記録を送らず、URL から印が消える", async ({ page }) => {
	await asHuman(page);
	await page.goto("/songs?notrack");
	await expect.poll(() => page.evaluate(() => localStorage.getItem("cool:no-track"))).toBe("1");
	expect(new URL(page.url()).search).toBe("");
	let posted = false;
	page.on("request", (r) => {
		if (r.url().endsWith("/api/events")) posted = true;
	});
	await page.goto("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	await page.goto("/post");
	await page.waitForTimeout(500);
	expect(posted).toBe(false);
});

test("automated browsers send no events", async ({ page }) => {
	const posted: string[] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/api/events")) posted.push(r.url());
	});
	await page.goto("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	// ページを離れるときに送る分も出ない
	await page.goto("/post");
	// 10秒ごとにまとめて送る分も出ない
	await page.waitForTimeout(11_000);
	expect(posted).toEqual([]);
});

test("記録の API は形の違うものを断り、知らない操作は捨てる", async ({ request }) => {
	expect((await request.post("/api/events", { data: { deviceId: "bad", events: [] } })).status()).toBe(400);
	const ok = await request.post("/api/events", {
		data: { deviceId: "e2e-device-0001", events: [{ name: "visit", detail: "feed" }, { name: "hack" }, { name: "share", detail: "<script>" }] },
	});
	expect(ok.status()).toBe(204);
	// まとめて送れる上限（40件）でも保存できる（D1 の値の数の上限を超えない）
	const many = Array.from({ length: 40 }, () => ({ name: "feed_view", momentId: 1, songId: "1", detail: "new" }));
	expect((await request.post("/api/events", { data: { deviceId: "e2e-device-0002", events: many } })).status()).toBe(204);
});
