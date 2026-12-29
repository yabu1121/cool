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

// フィードの案内の途中。ほかのページへ行って戻っても、できた操作の案内をもう一度出さないように持っておく（タブを閉じるまで）
export const feedTour = {
	/** 音を出した */
	heard: false,
	/** 自分で次の曲へ進んだ */
	moved: false,
	/** 見た切り抜き */
	clips: new Set<number>(),
};
