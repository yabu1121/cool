import { expect, test } from "@playwright/test";
import { pickVideos, usableVideo } from "../src/worker/youtube";

const song = { title: "ギャグにしようぜ", artistName: "My Hair is Bad", albumName: "angels", durationMs: 192707 };
const audio = {
	youtubeId: "n0F_WKe_PAI",
	title: "Gag Ni Shiyouze",
	channel: "My Hair Is Bad - Topic",
	seconds: 193,
	views: 10,
	description: "Provided to YouTube by Universal Music Group\n\nGag Ni Shiyouze · My Hair Is Bad\n\nAngels\n\n℗ 2022",
};
const cover = {
	youtubeId: "9cC-W51dtfg",
	title: "【My Hair is Bad/ギャグにしようぜ】ベース弾いてみた",
	channel: "someone",
	seconds: 205,
	views: 20,
	description: "",
};

test("picks the album audio with a romanized title as official", { tag: "@once" }, () => {
	const picked = pickVideos([cover, audio], song);
	expect(picked.map((v) => [v.youtubeId, v.title, v.kind])).toEqual([
		[cover.youtubeId, cover.title, "cover"],
		[audio.youtubeId, song.title, "official"],
	]);
});

test("ignores romanized audio unless artist, length and album all match", { tag: "@once" }, () => {
	const wrong = [
		{ ...audio, channel: "Someone Else - Topic" },
		{ ...audio, channel: "My Hair Is Bad fan" },
		{ ...audio, seconds: 196 },
		{ ...audio, description: audio.description.replace("Angels", "ghosts") },
		{ ...audio, description: "" },
		{ ...audio, title: "アフターアワー" },
	];
	for (const v of wrong) expect(pickVideos([v], song)).toEqual([]);
	expect(pickVideos([audio], { ...song, albumName: null })).toEqual([]);
});

test("does not guess when two tracks match", { tag: "@once" }, () => {
	expect(pickVideos([audio, { ...audio, youtubeId: "AAAv9LQ8Hr0", title: "Maboroshi" }], song)).toEqual([]);
});

test("allows lyric videos only from the artist's own channel", { tag: "@once" }, () => {
	const chevon = { title: "サクラループ", artistName: "Chevon" };
	const title = "サクラループ／Chevon 【Lyric Video】";
	expect(usableVideo(title, "Chevon-シェボン", chevon)).toBe(true);
	expect(usableVideo(title, "lyrics room Official", chevon)).toBe(false);
	expect(usableVideo(title, "Chevon 歌詞まとめ", chevon)).toBe(false);
	expect(usableVideo("サクラループ リアクション lyric", "Chevon-シェボン", chevon)).toBe(false);
});
