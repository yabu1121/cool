import type { Song } from "./api";

// フィードで聴いた曲（新しい順）。切り抜く入口で、曲を探さずに選べるように出す。タブを閉じるまで覚えておく
export type Heard = {
	song: Song;
	youtubeId: string | null;
	seconds: number;
	endSeconds: number;
};

const KEY = "cool:heard";
const MAX = 8;

export const heardSongs = (): Heard[] => {
	try {
		return JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Heard[];
	} catch {
		return [];
	}
};

export const rememberHeard = (heard: Heard) => {
	const others = heardSongs().filter((x) => x.song.id !== heard.song.id);
	try {
		sessionStorage.setItem(KEY, JSON.stringify([heard, ...others].slice(0, MAX)));
	} catch {
		// 残せなくても、曲を探して選べる
	}
};
