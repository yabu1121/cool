import type { Range } from "../YouTubePlayer";

export const LEN_MAX = 60;
// ボタンで短くできるのはここまで。曲の終わりぎわで押したときも、この長さは取る
export const LEN_MIN = 5;

/** 始まりと長さから、曲の中に収まる区間を作る。はしに当たったら長さはそのままで、始まりのほうをずらす */
export const placeRange = (start: number, len: number, duration: number): Range => {
	const total = Math.max(1, Math.floor(duration));
	const size = Math.min(LEN_MAX, total, Math.max(1, Math.round(len)));
	const from = Math.min(total - size, Math.max(0, Math.round(start)));
	return { start: from, end: from + size };
};

/** 始まりは動かさず、長さだけを変える */
export const resizeRange = (range: Range, len: number, duration: number): Range => ({
	start: range.start,
	end: range.start + Math.max(1, Math.min(LEN_MAX, Math.floor(duration) - range.start, Math.round(len))),
});

/** 「今のとこ！」で選ぶ区間。押したところを始まりにし、曲の終わりに当たったら長さのほうを短くする */
export const rangeFrom = (now: number, len: number, duration: number): Range => {
	const total = Math.max(1, Math.floor(duration));
	// 頭が欠けないよう、秒の途中で押したらその秒の始まりから
	const start = Math.max(0, Math.min(Math.floor(now), total - LEN_MIN));
	return resizeRange({ start, end: start }, len, duration);
};
