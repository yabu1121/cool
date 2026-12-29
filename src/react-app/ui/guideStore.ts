import { tokens } from "./tokens";

// 使い方の案内を見たかどうか
const GUIDE_KEY = "cool:feed-guide-seen";
const CUT_GUIDE_KEY = "cool:cut-guide-seen";

const seen = (key: string) => {
	try {
		return !!localStorage.getItem(key);
	} catch {
		return true;
	}
};
const mark = (key: string) => {
	try {
		localStorage.setItem(key, "1");
	} catch {
		// 保存できなくても閉じる
	}
};

export const guideSeen = () => seen(GUIDE_KEY);
export const markGuideSeen = () => mark(GUIDE_KEY);

// 前に切り抜いたことがある人には、切り抜く画面の案内を出さない
export const cutGuideSeen = () => seen(CUT_GUIDE_KEY) || Object.keys(tokens.get()).length > 0;
export const markCutGuideSeen = () => mark(CUT_GUIDE_KEY);

// 曲を選ぶ画面の案内。文字を入れるか曲を選ぶと、もう出さない
const PICK_GUIDE_KEY = "cool:pick-guide-seen";
export const pickGuideSeen = () => seen(PICK_GUIDE_KEY) || cutGuideSeen();
export const markPickGuideSeen = () => mark(PICK_GUIDE_KEY);

/** learn：操作を覚える途中 / reacted：リアクションを押した直後（数が増えるのを見せる） / cut：下の✂へ誘っている */
export type TourLeg = "learn" | "reacted" | "cut";

// フィードの案内の途中。ほかのページへ行って戻っても、できた操作の案内をもう一度出さないように持っておく（タブを閉じるまで）
export const feedTour = {
	/** 音を出した */
	heard: false,
	/** 自分で次の曲へ進んだ */
	moved: false,
	/** 見た切り抜き */
	clips: new Set<number>(),
	leg: "learn" as TourLeg,
};
