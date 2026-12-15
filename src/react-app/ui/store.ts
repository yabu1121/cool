import { useSyncExternalStore } from "react";

export const createListStore = <T>(key: string) => {
	const listeners = new Set<() => void>();
	const read = (): T[] => {
		try {
			return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
		} catch {
			return [];
		}
	};
	let snapshot = read();
	const write = (next: T[]) => {
		snapshot = next;
		localStorage.setItem(key, JSON.stringify(next));
		for (const l of listeners) l();
	};
	const subscribe = (l: () => void) => {
		listeners.add(l);
		return () => {
			listeners.delete(l);
		};
	};
	return {
		get: () => snapshot,
		add: (v: T) => {
			if (!snapshot.includes(v)) write([...snapshot, v]);
		},
		remove: (v: T) => write(snapshot.filter((x) => x !== v)),
		clear: () => write([]),
		use: () => useSyncExternalStore(subscribe, () => snapshot),
	};
};

const volumeListeners = new Set<() => void>();
const readVolume = () => {
	const v = Number(localStorage.getItem("cool:volume"));
	return Number.isFinite(v) && localStorage.getItem("cool:volume") !== null ? Math.min(100, Math.max(0, v)) : 100;
};
let volumeSnapshot = readVolume();

export const volume = {
	get: () => volumeSnapshot,
	set: (v: number) => {
		volumeSnapshot = Math.round(Math.min(100, Math.max(0, v)));
		localStorage.setItem("cool:volume", String(volumeSnapshot));
		for (const l of volumeListeners) l();
	},
	use: () =>
		useSyncExternalStore(
			(l) => {
				volumeListeners.add(l);
				return () => {
					volumeListeners.delete(l);
				};
			},
			() => volumeSnapshot,
		),
};

// 区間を流し終えたら次の切り抜きへ進むか（切ると、同じ区間をくり返す）。決めていなければ進む
const autoNextListeners = new Set<() => void>();
let autoNextSnapshot = localStorage.getItem("cool:autoNext") !== "off";

export const autoNext = {
	get: () => autoNextSnapshot,
	set: (on: boolean) => {
		autoNextSnapshot = on;
		localStorage.setItem("cool:autoNext", on ? "on" : "off");
		for (const l of autoNextListeners) l();
	},
	use: () =>
		useSyncExternalStore(
			(l) => {
				autoNextListeners.add(l);
				return () => {
					autoNextListeners.delete(l);
				};
			},
			() => autoNextSnapshot,
		),
};

// 開発中（vite の開発サーバーと E2E）は、裏で音が鳴らないように音を消して始める。
// 音つきで確かめたいときは localStorage に cool:dev-sound=1 を入れる
export const startsMuted = () => {
	if (!import.meta.env.DEV) return false;
	try {
		return localStorage.getItem("cool:dev-sound") !== "1";
	} catch {
		return true;
	}
};

export const canSetVolume = () =>
	typeof navigator !== "undefined" && !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const myReactions = createListStore<string>("cool:rx");
export const blockedAuthors = createListStore<string>("cool:blocked");
export const reportedMoments = createListStore<number>("cool:reported");

export const visibleTo = <T extends { authorKey: string | null }>(list: T[], blocked: string[]) =>
	blocked.length === 0 ? list : list.filter((m) => !m.authorKey || !blocked.includes(m.authorKey));
