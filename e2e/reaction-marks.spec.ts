import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const zero = { cool: 0, shimiru: 0, agaru: 0, toriha: 0 };
const song = { id: "1", title: "テストの曲", artistName: "歌手", albumName: null, artworkUrl: null, durationMs: 200000, trackViewUrl: null };
const moment = {
	id: 1,
	songId: "1",
	seconds: 10,
	endSeconds: 25,
	youtubeId: "ZRtdQ81jPUQ",
	kind: "voice",
	body: "",
	likes: 0,
	authorKey: "someone",
	createdAt: "2026-12-20T00:00:00.000Z",
	reactions: zero,
	song,
};

type Server = { signedIn: boolean; kinds: string[]; meCalls: number };

// サーバーの記録を server に持たせる。途中で書き換えると、別の端末で付けた・外したのと同じになる
const open = async (page: Page, server: Server, marks: string[]) => {
	const reactions = () => Object.fromEntries(Object.keys(zero).map((k) => [k, server.kinds.includes(k) ? 1 : 0]));
	const user = { id: "u1", name: "テスト", email: "t@example.com", image: null };
	await page.addInitScript((m) => {
		if (sessionStorage.getItem("ready")) return;
		sessionStorage.setItem("ready", "1");
		localStorage.setItem("cool:rx", JSON.stringify(m));
	}, marks);
	await page.route("**/api/auth/get-session*", (r) => r.fulfill({ json: server.signedIn ? { user, session: { id: "s1", userId: "u1" } } : null }));
	await page.route("**/api/me/claim", (r) => r.fulfill({ json: { ok: true } }));
	await page.route(/\/api\/me\?/, (r) => {
		server.meCalls += 1;
		const reacted = server.kinds.length > 0 ? [{ ...moment, kinds: server.kinds, at: moment.createdAt }] : [];
		return r.fulfill({ json: { user: server.signedIn ? user : null, deletion: null, reacted, mine: [] } });
	});
	await page.route(/\/api\/moments(\?|$)/, (r) => r.fulfill({ json: { moments: [{ ...moment, reactions: reactions() }] } }));
	await page.route(/\/api\/moments\/1$/, (r) => r.fulfill({ json: { moment: { ...moment, reactions: reactions() }, song } }));
	await page.goto("/");
};

const button = (page: Page, label: string) => page.getByRole("group", { name: "リアクション" }).first().getByRole("button", { name: label });
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("drops a mark that was removed on another device", { tag: "@once" }, async ({ page }) => {
	await open(page, { signedIn: true, kinds: [], meCalls: 0 }, ["1:cool"]);
	await expect(button(page, "カッケー！")).toHaveAttribute("aria-pressed", "false");
});

test("drops marks left behind after signing out", { tag: "@once" }, async ({ page }) => {
	await open(page, { signedIn: false, kinds: [], meCalls: 0 }, ["1:cool"]);
	await expect(button(page, "カッケー！")).toHaveAttribute("aria-pressed", "false");
});

test("shows a reaction made on another device when coming back to the tab", { tag: "@once" }, async ({ page }) => {
	const server: Server = { signedIn: true, kinds: [], meCalls: 0 };
	await open(page, server, []);
	await expect(button(page, "シミル〜 0")).toHaveAttribute("aria-pressed", "false");
	await expect.poll(() => server.meCalls).toBeGreaterThan(0);
	server.kinds = ["shimiru"];
	await comeBack(page);
	await expect(button(page, "シミル〜 1")).toHaveAttribute("aria-pressed", "true");
});

test("keeps a tap made while the server record is still loading", { tag: "@once" }, async ({ page }) => {
	const server: Server = { signedIn: true, kinds: [], meCalls: 0 };
	await open(page, server, []);
	await expect.poll(() => server.meCalls).toBeGreaterThan(0);
	let release = () => {};
	const held = new Promise<void>((done) => {
		release = done;
	});
	let answered = false;
	await page.route(/\/api\/me\?/, async (r) => {
		await held;
		await r.fulfill({ json: { user: null, deletion: null, reacted: [], mine: [] } });
		answered = true;
	});
	await page.route("**/api/moments/1/reactions", (r) => r.fulfill({ json: { reactions: { ...zero, cool: 1 } } }));
	await comeBack(page);
	await button(page, "カッケー！").click();
	await expect(button(page, "カッケー！ 1")).toHaveAttribute("aria-pressed", "true");
	release();
	await expect.poll(() => answered).toBe(true);
	await page.waitForTimeout(300);
	await expect(button(page, "カッケー！ 1")).toHaveAttribute("aria-pressed", "true");
});

test("keeps the saved marks on screen while the page is loading", { tag: "@once" }, async ({ page }) => {
	const server: Server = { signedIn: true, kinds: ["cool"], meCalls: 0 };
	await page.addInitScript(() => {
		const seen: string[] = [];
		(window as unknown as { __marks: string[] }).__marks = seen;
		const save = Storage.prototype.setItem;
		Storage.prototype.setItem = function (k: string, v: string) {
			if (k === "cool:rx") seen.push(v);
			save.call(this, k, v);
		};
	});
	await open(page, server, ["1:cool"]);
	await expect.poll(() => server.meCalls).toBeGreaterThan(0);
	await expect(button(page, "カッケー！ 1")).toHaveAttribute("aria-pressed", "true");
	expect(await page.evaluate(() => (window as unknown as { __marks: string[] }).__marks)).not.toContain("[]");
});
