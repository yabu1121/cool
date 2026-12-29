import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { checkPastedVideo, listedSongs, songTitlesInVideo } from "../src/worker/youtube";

const artistName = "おいしくるメロンパン";
const medley = {
	title: "おいしくるメロンパン「空腹な動物のための / シュガーサーフ」(LIVE) from「eyes tour -春夏秋冬レイトショー- at 2024.11.7 TOKYO DOME CITY HALL」",
	channel: artistName,
};
const first = { id: "1", title: "空腹な動物のための", artistName, durationMs: 199000 };
const second = { id: "2", title: "シュガーサーフ", artistName, durationMs: 209000 };

test("splits song titles listed in one video", { tag: "@once" }, () => {
	expect(songTitlesInVideo(medley)).toEqual([first.title, second.title]);
	expect(songTitlesInVideo({ title: "「A曲／B曲／C曲」", channel: "x" })).toEqual(["A曲", "B曲", "C曲"]);
});

test("does not split a single song", { tag: "@once" }, () => {
	expect(songTitlesInVideo({ title: "ヨルシカ「ただ君に晴れ」", channel: "ヨルシカ" })).toEqual([]);
	expect(songTitlesInVideo({ title: "「ただ君に晴れ / ヨルシカ」", channel: "ヨルシカ Official" })).toEqual([]);
	expect(songTitlesInVideo({ title: "「Fate/Zero」", channel: "x" })).toEqual([]);
});

test("returns one search term per listed song", { tag: "@once" }, () => {
	expect(listedSongs(medley)).toEqual([
		{ title: first.title, artist: artistName, query: `${artistName} ${first.title}` },
		{ title: second.title, artist: artistName, query: `${artistName} ${second.title}` },
	]);
	expect(listedSongs({ title: "ヨルシカ「ただ君に晴れ」", channel: "ヨルシカ" })).toEqual([]);
});

const track = (song: typeof first, name = song.title, artist = song.artistName) => ({
	kind: "song",
	trackId: Number(song.id),
	trackName: name,
	artistId: 9,
	artistName: artist,
	trackTimeMillis: song.durationMs,
});

const pasteMedley = async (page: Page, results: (term: string) => object[] | null) => {
	await page.route("**/api/resolve", (r) =>
		r.fulfill({
			json: { youtubeId: "hmsOlZhyfGc", start: null, video: medley, query: listedSongs(medley)[0]?.query, listed: listedSongs(medley), candidates: [] },
		}),
	);
	await page.route("https://i.ytimg.com/**", (r) => r.abort());
	await page.route(/itunes\.apple\.com\/search/, (r) => {
		const found = results(new URL(r.request().url()).searchParams.get("term") ?? "");
		return found ? r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { results: found } }) : r.fulfill({ status: 503 });
	});
	await page.goto("/songs");
	await page.getByRole("searchbox").fill("https://www.youtube.com/watch?v=hmsOlZhyfGc&list=RDhmsOlZhyfGc&start_radio=1");
	return page.getByRole("radiogroup", { name: "どの曲ですか？" }).getByRole("radio");
};

test("shows every listed song in order and lets the second one be picked", async ({ page }) => {
	const choices = await pasteMedley(page, (term) =>
		term.includes(first.title)
			? [track({ ...first, id: "5" }, "水仙"), track(first)]
			: [track({ ...second, id: "4" }, "シュガーサーフ_remember take"), track({ ...second, id: "3" }, second.title, "someone else"), track(second)],
	);
	await expect(choices).toHaveCount(2);
	await expect(choices.nth(0)).toContainText(first.title);
	await expect(choices.nth(1)).toContainText(`${second.title}${artistName}`);
	await choices.nth(1).click();
	await expect(choices.nth(1)).toHaveAttribute("aria-checked", "true");
});

test("keeps the other song when one search fails", async ({ page }) => {
	const choices = await pasteMedley(page, (term) => (term.includes(first.title) ? null : [track(second)]));
	await expect(choices).toHaveCount(1);
	await expect(choices).toContainText(second.title);
});

test("allows a longer video only when it lists several songs", { tag: "@once" }, () => {
	expect(checkPastedVideo(medley, first, 491)).toBeNull();
	expect(checkPastedVideo(medley, second, 491)).toBeNull();
	expect(checkPastedVideo(medley, first, 3600)).toContain("動画の長さが曲と合いません");
	expect(checkPastedVideo({ title: "おいしくるメロンパン「シュガーサーフ」", channel: artistName }, second, 491)).toContain("動画の長さが曲と合いません");
});
