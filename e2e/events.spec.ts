import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";

type Sent = { deviceId: string; events: { name: string; momentId?: number; detail?: string }[] };

// 自動操作のブラウザは記録を送らないので、人が開いたときと同じ状態にする
const asHuman = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));

const sentEvents = (req: Request) => (req.postDataJSON() as Sent).events;

test("フィードを開くと、来たことと見た切り抜きが記録に送られる", { tag: "@once" }, async ({ page }) => {
	await asHuman(page);
	const events: Sent["events"] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/api/events") && r.method() === "POST") events.push(...sentEvents(r));
	});
	await page.clock.install();
	await page.goto("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	// ためた記録は10秒ごとにまとめて送られるので、時計を進めながら待つ
	await expect
		.poll(async () => {
			await page.clock.runFor(10_000);
			return events.find((e) => e.name === "feed_view")?.momentId ?? 0;
		})
		.toBeGreaterThan(0);
	expect(events).toContainEqual(expect.objectContaining({ name: "visit", detail: "feed" }));
});

test("?notrack を付けて開いた端末は記録を送らず、URL から印が消える", { tag: "@once" }, async ({ page }) => {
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

test("automated browsers send no events", { tag: "@once" }, async ({ page }) => {
	const posted: string[] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/api/events")) posted.push(r.url());
	});
	await page.clock.install();
	await page.goto("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	// ページを離れるときに送る分も出ない
	await page.goto("/post");
	// 10秒ごとにまとめて送る分も出ない
	await page.clock.runFor(11_000);
	// 送っていれば、ここまでに届く
	await page.waitForTimeout(500);
	expect(posted).toEqual([]);
});

test("記録の API は形の違うものを断り、知らない操作は捨てる", { tag: "@once" }, async ({ request }) => {
	expect((await request.post("/api/events", { data: { deviceId: "bad", events: [] } })).status()).toBe(400);
	const ok = await request.post("/api/events", {
		data: { deviceId: "e2e-device-0001", events: [{ name: "visit", detail: "feed" }, { name: "hack" }, { name: "share", detail: "<script>" }] },
	});
	expect(ok.status()).toBe(204);
	// まとめて送れる上限（40件）でも保存できる（D1 の値の数の上限を超えない）
	const many = Array.from({ length: 40 }, () => ({ name: "feed_view", momentId: 1, songId: "1", detail: "new" }));
	expect((await request.post("/api/events", { data: { deviceId: "e2e-device-0002", events: many } })).status()).toBe(204);
});

// 開いたときに送られる「どこから来たか」。送られなければ空
const sourcesOn = async (page: Page, open: () => Promise<unknown>) => {
	await asHuman(page);
	const events: Sent["events"] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/api/events") && r.method() === "POST") events.push(...sentEvents(r));
	});
	await page.clock.install();
	await open();
	await expect
		.poll(async () => {
			await page.clock.runFor(10_000);
			return events.some((e) => e.name === "visit");
		})
		.toBe(true);
	return events.filter((e) => e.name === "source").map((e) => e.detail);
};

for (const [referer, source] of [
	["https://t.co/abc", "x"],
	["https://www.google.com/", "search"],
	["https://example.com/", "other"],
	[undefined, "direct"],
] as const) {
	test(`records ${source} as the source when the referrer is ${referer ?? "empty"}`, { tag: "@once" }, async ({ page }) => {
		expect(await sourcesOn(page, () => page.goto("/songs", { referer }))).toEqual([source]);
	});
}

test("records line as the source inside the LINE browser", { tag: "@once" }, async ({ page }) => {
	await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone) Safari Line/15.0.0" }));
	expect(await sourcesOn(page, () => page.goto("/songs"))).toEqual(["line"]);
});

test("records no source when coming back from the Google login", { tag: "@once" }, async ({ page }) => {
	expect(await sourcesOn(page, () => page.goto("/songs", { referer: "https://accounts.google.com/" }))).toEqual([]);
});
