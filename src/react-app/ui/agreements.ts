import { createListStore } from "./store";

export const agreements = createListStore<string>("cool:agreed");
const TERMS = "terms-2026-12-10c";
const PRIVACY = "privacy-2026-12-10d";

export type Scope = "all" | "privacy";

export const keysOf = (scope: Scope) => (scope === "all" ? [TERMS, PRIVACY] : [PRIVACY]);

export const useAgreed = (scope: Scope) => {
	const list = agreements.use();
	return keysOf(scope).every((k) => list.includes(k));
};
