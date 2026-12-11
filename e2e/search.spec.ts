import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Apple に送った検索語を記録し、どの語にも1曲だけ返す
const recordSearches = async (page: Page) => {
	const terms: string[] = [];
	await page.route(/itunes\.apple\.com\/search/, (r) => {
		const term = new URL(r.request().url()).searchParams.get("term") ?? "";
		terms.push(term);
		const song = { kind: "song", trackId: 1, trackName: `${term} の曲`, artistId: 2, artistName: "テスト", trackTimeMillis: 1 };
		return r.fulfill({
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: JSON.stringify({ resultCount: 1, results: [song] }),
		});
	});
	return terms;
};

test("ゆっくり打っても、打ち終わってから1回だけ送る", async ({ page }) => {
	const terms = await recordSearches(page);
	await page.goto("/songs");
	await page.getByRole("searchbox").pressSequentially("yoasobi", { delay: 400 });
	await expect(page.getByText("yoasobi の曲")).toBeVisible();
	expect(terms).toEqual(["yoasobi"]);
});

test("変換を確定しないまま待っても結果が出て、変換途中の語は送らない", async ({ page }) => {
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
		await page.waitForTimeout(400);
	}
	await expect(page.getByText("よあそび の曲")).toBeVisible();
	expect(terms).toEqual(["よあそび"]);
});
