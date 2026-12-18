// 初めて来たときの案内。PC は真ん中に、スマホは下から、一度だけ出す。設定の「使い方」から、もう一度出せる
export const SEEN_KEY = "cool:welcome-seen";

let open = (() => {
	try {
		return !localStorage.getItem(SEEN_KEY);
	} catch {
		return false;
	}
})();
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
	open = v;
	for (const l of listeners) l();
};

export const showWelcome = () => setOpen(true);

export const closeWelcome = () => {
	try {
		localStorage.setItem(SEEN_KEY, "1");
	} catch {
		// 保存できなくても閉じる
	}
	setOpen(false);
};

export const isWelcomeOpen = () => open;
export const subscribeWelcome = (l: () => void) => {
	listeners.add(l);
	return () => {
		listeners.delete(l);
	};
};
