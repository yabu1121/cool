import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Apple に送った検索語を記録し、どの語にも1曲だけ返す（delayMs だけ遅らせて）
const recordSearches = async (page: Page, delayMs = 0) => {
	const terms: string[] = [];
	await page.route(/itunes\.apple\.com\/search/, async (r) => {
		const term = new URL(r.request().url()).searchParams.get("term") ?? "";
		terms.push(term);
		await new Promise((done) => setTimeout(done, delayMs));
		const song = { kind: "song", trackId: 1, trackName: `${term} の曲`, artistId: 2, artistName: "テスト", trackTimeMillis: 1 };
		return r.fulfill({
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: JSON.stringify({ resultCount: 1, results: [song] }),
		});
	});
	return terms;
};

test("ゆっくり打っても、打ち終わってから1回だけ送る", { tag: "@once" }, async ({ page }) => {
	const terms = await recordSearches(page);
	await page.goto("/songs");
	await page.getByRole("searchbox").pressSequentially("yoasobi", { delay: 400 });
	await expect(page.getByText("yoasobi の曲")).toBeVisible();
	expect(terms).toEqual(["yoasobi"]);
});

test("変換を確定しないまま待っても結果が出て、変換途中の語は送らない", { tag: "@once" }, async ({ page }) => {
	const terms = await recordSearches(page);
	await page.goto("/songs");
	await page.getByRole("searchbox").click();
	const cdp = await page.context().newCDPSession(page);
	let before = "";
	for (const text of ["よ", "よあ", "よあそ", "よあそび"]) {
		await cdp.send("Input.imeSetComposition", {
			text,
			selectionStart: text.length,
			selectionEnd: text.length,
			replacementStart: 0,
			replacementEnd: before.length,
		});
		before = text;
		if (text === "よ") await expect(page.getByRole("status")).toHaveText("探しています…");
		await page.waitForTimeout(400);
	}
	await expect(page.getByText("よあそび の曲")).toBeVisible();
	await expect(page.getByRole("status")).toBeHidden();
	expect(terms).toEqual(["よあそび"]);
});

test("変換候補を選んでいる間に送った語は、返事を待つ間に確定しても送り直さない", { tag: "@once" }, async ({ page }) => {
	const terms = await recordSearches(page, 800);
	await page.goto("/songs");
	await page.getByRole("searchbox").click();
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Input.imeSetComposition", { text: "溺愛", selectionStart: 2, selectionEnd: 2 });
	await expect.poll(() => terms.length).toBe(1);
	await cdp.send("Input.insertText", { text: "溺愛" });
	await expect(page.getByText("溺愛 の曲")).toBeVisible();
	await page.waitForTimeout(800);
	expect(terms).toEqual(["溺愛"]);
});

const chartSong = (id: number) => ({ kind: "song", trackId: id, trackName: `人気の曲${id}`, artistId: id, artistName: "テスト", trackTimeMillis: 200_000 });

test("cut page lists popular songs before typing and hides them while typing", async ({ page }) => {
	await page.route("**/api/popular-songs", (r) => r.fulfill({ json: { ids: ["12", "11"] } }));
	await page.route(/itunes\.apple\.com\/lookup/, (r) =>
		r.fulfill({ json: { results: [chartSong(11), chartSong(12)] }, headers: { "access-control-allow-origin": "*" } }),
	);
	await recordSearches(page);
	await page.goto("/post");
	await expect(page.getByRole("heading", { name: "いま人気の曲" })).toBeVisible();
	// ランキングの順に並ぶ
	await expect(page.locator(".results .title")).toHaveText(["人気の曲12", "人気の曲11"]);
	await expect(page.getByRole("link", { name: /人気の曲12/ })).toHaveAttribute("href", "/songs/12/cut");
	await page.getByRole("searchbox").fill("あ");
	await expect(page.getByRole("heading", { name: "いま人気の曲" })).toHaveCount(0);
	await page.getByRole("searchbox").fill("");
	await expect(page.getByRole("heading", { name: "いま人気の曲" })).toBeVisible();
});

test("cut page falls back to songs clipped on cool when the chart is unavailable", async ({ page }) => {
	await page.route("**/api/popular-songs", (r) => r.fulfill({ status: 502, json: { error: "x" } }));
	await page.goto("/post");
	await expect(page.getByRole("heading", { name: "よく切り抜かれている曲" })).toBeVisible();
	await expect(page.locator(".results .result").first()).toBeVisible();
});
