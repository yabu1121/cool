import { useSyncExternalStore } from "react";

// 届いた切り抜きに「お返しに1曲送る」で来ている間か。切り抜いたあとに、送るボタンをいちばん大きく出すのに使う
const listeners = new Set<() => void>();
let now = false;

const CUT = /^\/songs\/[^/]+\/cut$/;

const set = (on: boolean) => {
	if (now === on) return;
	now = on;
	for (const l of listeners) l();
};

// お返しの曲を選ぶ画面で始まり、切り抜く画面まで続く。ほかの画面へ移ったら終わる
export const followReply = (pathname: string, search: string) => {
	if (CUT.test(pathname)) return;
	set(pathname === "/post" && new URLSearchParams(search).has("reply"));
};

export const useReplying = () =>
	useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => {
				listeners.delete(l);
			};
		},
		() => now,
	);
