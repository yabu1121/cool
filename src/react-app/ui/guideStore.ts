import { SEEN_KEY as WELCOME_KEY } from "./welcomeStore";

// 使い方ガイドを見たかどうか
const GUIDE_KEY = "cool:feed-guide-seen";

export const guideSeen = () => {
	try {
		return !!localStorage.getItem(GUIDE_KEY);
	} catch {
		return true;
	}
};

export const markGuideSeen = () => {
	try {
		localStorage.setItem(GUIDE_KEY, "1");
		localStorage.setItem(WELCOME_KEY, "1");
	} catch {
		// 保存できなくても閉じる
	}
};
