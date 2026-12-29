import { useSyncExternalStore } from "react";
import { save } from "./save";

const KEY = "cool:tokens";
const listeners = new Set<() => void>();

const read = (): Record<string, string> => {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
	} catch {
		return {};
	}
};

let snapshot = read();

const write = (next: Record<string, string>) => {
	snapshot = next;
	save(KEY, JSON.stringify(next));
	for (const l of listeners) l();
};

export const tokens = {
	get: () => snapshot,
	set: (id: number, token: string) => write({ ...snapshot, [id]: token }),
	clear: () => write({}),
	remove: (id: number) => {
		const next = { ...snapshot };
		delete next[id];
		write(next);
	},
	use: () =>
		useSyncExternalStore(
			(l) => {
				listeners.add(l);
				return () => {
					listeners.delete(l);
				};
			},
			() => snapshot,
		),
};
