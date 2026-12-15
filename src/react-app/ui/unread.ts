import { useEffect, useSyncExternalStore } from "react";
import { api } from "../api";

// 未読のお知らせの数。入口の赤い点と設定の一覧で使う。開いたときと、タブに戻ったときに読み直す
let count = 0;
const listeners = new Set<() => void>();
const set = (n: number) => {
	if (n === count) return;
	count = n;
	for (const l of listeners) l();
};

let last = 0;
const REFRESH_MS = 60_000;
export const refreshUnread = (force = false) => {
	if (!force && Date.now() - last < REFRESH_MS) return;
	last = Date.now();
	api
		.unread()
		.then((r) => set(r.unread))
		.catch(() => undefined);
};

export const setUnread = set;

export const useUnread = () => {
	useEffect(() => {
		refreshUnread();
		const onVisible = () => document.visibilityState === "visible" && refreshUnread();
		document.addEventListener("visibilitychange", onVisible);
		return () => document.removeEventListener("visibilitychange", onVisible);
	}, []);
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => {
				listeners.delete(l);
			};
		},
		() => count,
	);
};
