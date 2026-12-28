import type { Range } from "../YouTubePlayer";

export const LEN_MAX = 60;

/** 始まりと長さから、曲の中に収まる区間を作る。はしに当たったら長さはそのままで、始まりのほうをずらす */
export const placeRange = (start: number, len: number, duration: number): Range => {
	const total = Math.max(1, Math.floor(duration));
	const size = Math.min(LEN_MAX, total, Math.max(1, Math.round(len)));
	const from = Math.min(total - size, Math.max(0, Math.round(start)));
	return { start: from, end: from + size };
};
