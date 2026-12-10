import { useSyncExternalStore } from "react";

export const createListStore = <T,>(key: string) => {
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

export const myReactions = createListStore<string>("cool:rx");
export const blockedAuthors = createListStore<string>("cool:blocked");
export const reportedMoments = createListStore<number>("cool:reported");

export const visibleTo = <T extends { authorKey: string | null }>(list: T[], blocked: string[]) =>
	blocked.length === 0 ? list : list.filter((m) => !m.authorKey || !blocked.includes(m.authorKey));
