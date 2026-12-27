import { expect, test } from "@playwright/test";
import { checkPastedVideo, findSongsInVideo, songTitlesInVideo } from "../src/worker/youtube";

const artistName = "おいしくるメロンパン";
const medley = {
	title: "おいしくるメロンパン「空腹な動物のための / シュガーサーフ」(LIVE) from「eyes tour -春夏秋冬レイトショー- at 2024.11.7 TOKYO DOME CITY HALL」",
	channel: artistName,
};
const first = { id: "1", title: "空腹な動物のための", artistName, durationMs: 199000 };
const second = { id: "2", title: "シュガーサーフ", artistName, durationMs: 209000 };

test("splits song titles listed in one video", () => {
	expect(songTitlesInVideo(medley)).toEqual([first.title, second.title]);
	expect(songTitlesInVideo({ title: "「A曲／B曲／C曲」", channel: "x" })).toEqual(["A曲", "B曲", "C曲"]);
});

test("does not split a single song", () => {
	expect(songTitlesInVideo({ title: "ヨルシカ「ただ君に晴れ」", channel: "ヨルシカ" })).toEqual([]);
	expect(songTitlesInVideo({ title: "「ただ君に晴れ / ヨルシカ」", channel: "ヨルシカ Official" })).toEqual([]);
	expect(songTitlesInVideo({ title: "「Fate/Zero」", channel: "x" })).toEqual([]);
});

test("finds each listed song in order and prefers the channel artist", async () => {
	const other = { ...second, id: "3", artistName: "someone else" };
	const remake = { ...second, id: "4", title: "シュガーサーフ_remember take" };
	const search = async (term: string) => (term.includes(first.title) ? [first] : [remake, other, second]);
	expect((await findSongsInVideo(medley, search)).map((s) => s.id)).toEqual(["1", "2"]);
});

test("keeps the other song when one search fails", async () => {
	const search = async (term: string) => {
		if (term.includes(first.title)) throw new Error("itunes 503");
		return [second];
	};
	expect((await findSongsInVideo(medley, search)).map((s) => s.id)).toEqual(["2"]);
});

test("allows a longer video only when it lists several songs", () => {
	expect(checkPastedVideo(medley, first, 491)).toBeNull();
	expect(checkPastedVideo(medley, second, 491)).toBeNull();
	expect(checkPastedVideo(medley, first, 3600)).toContain("動画の長さが曲と合いません");
	expect(checkPastedVideo({ title: "おいしくるメロンパン「シュガーサーフ」", channel: artistName }, second, 491)).toContain("動画の長さが曲と合いません");
});
