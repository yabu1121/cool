import { expect, test } from "./fixtures";

const SONG = "1648876333";
const VIDEO = "vidaxxxxxxx";
const OTHER = "vidbxxxxxxx";
const rx = (cool: number, agaru = 0) => ({ cool, shimiru: 0, agaru, toriha: 0 });
const moment = (id: number, seconds: number, endSeconds: number, reactions: ReturnType<typeof rx>, more = {}) => ({
	id,
	songId: SONG,
	seconds,
	endSeconds,
	youtubeId: VIDEO,
	kind: "guitar",
	body: "",
	likes: 0,
	authorKey: null,
	createdAt: "2026-12-20T00:00:00.000Z",
	reactions,
	...more,
});
const MOMENTS = [
	moment(9001, 6, 15, rx(1), { kind: "intro", body: "最初の音で決まり" }),
	moment(9002, 77, 101, rx(4, 2), { body: "ここで空気が変わる" }),
	moment(9003, 160, 178, rx(1, 1), { kind: "bass", youtubeId: OTHER }),
];

type Page = import("@playwright/test").Page;
type Fake = { __ytPlayer: { t: number; state: number; vid: string } };

const open = async (page: Page, path = `/songs/${SONG}`, moments: unknown[] = MOMENTS) => {
	await page.route(`**/api/songs/${SONG}`, async (r) => {
		const j = await (await r.fetch()).json();
		const videos = [VIDEO, OTHER].map((youtubeId) => ({ youtubeId, title: youtubeId, channel: "テスト", seconds: 198, views: 1, kind: "official" }));
		await r.fulfill({ json: { ...j, song: { ...j.song, youtubeId: VIDEO }, videos, moments, ownIds: [] } });
	});
	await page.goto(path);
	await expect(page.getByRole("heading", { name: "この曲の切り抜き" })).toBeVisible();
};
const player = (page: Page) =>
	page.evaluate(() => {
		const p = (window as unknown as Fake).__ytPlayer;
		return { t: p.t, state: p.state, vid: p.vid };
	});
const rows = (page: Page) => page.locator(".sl-list li");

test("開くと、いちばん反応の多い切り抜きの区間が流れ、一覧は反応の多い順に並ぶ", async ({ page }) => {
	await open(page);
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
	const now = await player(page);
	expect(now.vid).toBe(VIDEO);
	expect(now.t).toBeGreaterThanOrEqual(77);
	expect(now.t).toBeLessThan(101);
	await expect(rows(page).locator(".sl-range")).toHaveText(["1:17 – 1:41", "2:40 – 2:58", "0:06 – 0:15"]);
	await expect(
		rows(page)
			.first()
			.getByRole("button", { name: /1:17から1:41/ }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".sl-stats")).toContainText("3本");
	await expect(page.locator(".sl-stats dd").nth(1)).toHaveText("9");
	await expect(page.getByText("どの動画で切り抜く？")).toHaveCount(0);
});

test("一覧から押すと、その区間に替わる。違う動画の切り抜きは、その動画に替わる", async ({ page }) => {
	await open(page);
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
	await page.getByRole("button", { name: /0:06から0:15/ }).click();
	await expect(page.getByRole("button", { name: /0:06から0:15/ })).toHaveAttribute("aria-pressed", "true");
	await expect.poll(async () => (await player(page)).t).toBeLessThan(15);
	await page.getByRole("button", { name: /2:40から2:58/ }).click();
	await expect.poll(async () => (await player(page)).vid).toBe(OTHER);
	expect((await player(page)).t).toBeGreaterThanOrEqual(160);
});

test("区間付きのリンクから開くと、その区間から流れる", async ({ page }) => {
	await open(page, `/songs/${SONG}?t=6&e=15&v=${VIDEO}`);
	await expect(page.getByRole("button", { name: "一時停止" })).toBeVisible();
	expect((await player(page)).t).toBeLessThan(15);
	await expect(page.getByRole("button", { name: /0:06から0:15/ })).toHaveAttribute("aria-pressed", "true");
});

test("始まりだけの前のリンクは、切り抜く画面で開く", async ({ page }) => {
	await page.goto(`/songs/${SONG}?t=64`);
	await expect(page).toHaveURL(new RegExp(`/songs/${SONG}/cut\\?t=64$`));
	await expect(page.getByRole("button", { name: "今のとこ！" })).toBeVisible();
});

test("「この曲で切り抜く」で切り抜く画面へ進み、戻るで聴く画面に戻る", async ({ page }) => {
	await open(page);
	await page.getByRole("link", { name: "この曲で切り抜く" }).click();
	await expect(page).toHaveURL(new RegExp(`/songs/${SONG}/cut$`));
	await page.getByRole("link", { name: "戻る" }).click();
	await expect(page).toHaveURL(new RegExp(`/songs/${SONG}$`));
	await expect(rows(page)).toHaveCount(3);
});

test("まだ切り抜きがない曲は、何も流さず「この曲で切り抜く」を出す", async ({ page }) => {
	await open(page, undefined, []);
	await expect(page.locator(".sl-video")).toContainText("まだ切り抜かれていません");
	await expect(page.locator(".sl-video iframe, .fake-yt")).toHaveCount(0);
	await expect(page.getByRole("link", { name: "この曲で切り抜く" })).toBeVisible();
	await expect(page.locator(".sl-stats")).toContainText("0本");
	// 送る切り抜きがないので、「友だちに送る」は出さない
	await expect(page.getByRole("button", { name: "友だちに送る" })).toHaveCount(0);
});

test("「友だちに送る」は、いま流している切り抜きを送る。音楽アプリはいつも出ている", async ({ page }) => {
	await open(page);
	for (const name of ["Spotify", "YouTube Music"]) await expect(page.getByRole("link", { name })).toBeVisible();
	await page.getByRole("button", { name: /0:06から0:15/ }).click();
	await page.getByRole("button", { name: "友だちに送る" }).click();
	const sheet = page.getByRole("dialog", { name: "友だちに送る" });
	await expect(sheet.getByText(/0:06$/)).toBeVisible();
	const href = await sheet.getByRole("link", { name: "LINE で送る" }).getAttribute("href");
	expect(decodeURIComponent(href ?? "")).toContain("/c/9001");
});

test("切り抜く画面の一覧の「…」からも、同じ「友だちに送る」が開く", async ({ page }, info) => {
	await open(page);
	await page.goto(`/songs/${SONG}/cut?v=${VIDEO}`);
	if (info.project.name === "phone") await page.getByRole("button", { name: /この曲の切り抜き/ }).click();
	await page.locator(".sg-clips li").first().getByRole("button", { name: "その他" }).click();
	await page.getByRole("button", { name: "友だちに送る" }).click();
	await expect(page.getByRole("dialog", { name: "友だちに送る" }).getByRole("link", { name: "LINE で送る" })).toBeVisible();
	// 送る画面だけを閉じる。スマホでは、下の一覧は開いたまま
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "友だちに送る" })).toHaveCount(0);
	await expect(page.locator(".sg-clips li").first()).toBeVisible();
});
