import { useEffect, useState } from "react";
import type { Song } from "./api";

// 読んだ一覧を、ページを移っても持っておく。開き直したときは手元の分をすぐ出し、裏で読み直して差し替える。
// 置き場はタブを閉じるまでのメモリだけ（古い一覧が次に開いたときまで残らないように）
const MAX_ENTRIES = 60;
const store = new Map<string, unknown>();
const running = new Map<string, Promise<unknown>>();
// 捨てた回数。捨てる前に出た読み込みの返事は、あとから届いても置かない（ログアウト前の「自分の分」が戻らないように）
let generation = 0;

const put = (key: string, data: unknown) => {
	store.delete(key);
	store.set(key, data);
	if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
};

export const keep = put;

export const peek = <T>(key: string) => store.get(key) as T | undefined;

// 同じものを同時に読みに行かない（StrictMode の二度呼びや、同じ一覧を使う2つの部品のため）
export const fetchCached = <T>(key: string, load: () => Promise<T>): Promise<T> => {
	const now = running.get(key);
	if (now) return now as Promise<T>;
	const started = generation;
	const p = load()
		.then((data) => {
			if (started === generation) put(key, data);
			return data;
		})
		.finally(() => {
			if (running.get(key) === p) running.delete(key);
		});
	running.set(key, p);
	return p;
};

// 書き込んだあと、古い一覧を出さないように捨てる
export const forget = (...prefixes: string[]) => {
	generation += 1;
	const hit = (k: string) => prefixes.some((p) => k.startsWith(p));
	for (const k of [...store.keys()]) if (hit(k)) store.delete(k);
	for (const k of [...running.keys()]) if (hit(k)) running.delete(k);
};

type State<T> = { key: string; data: T | undefined; error: string | null };

// 手元にあればそれを返し、毎回裏で読み直す。読み直しに失敗しても、手元の分があればそのまま出す
export const useCached = <T>(key: string, load: () => Promise<T>) => {
	const [state, setState] = useState<State<T>>(() => ({ key, data: peek<T>(key), error: null }));
	useEffect(() => {
		let on = true;
		fetchCached(key, load)
			.then((data) => on && setState({ key, data, error: null }))
			.catch((e: Error) => on && setState({ key, data: peek<T>(key), error: peek(key) === undefined ? e.message : null }));
		return () => {
			on = false;
		};
		// oxlint-disable-next-line react/exhaustive-deps -- 何を読むかは key で決まる
	}, [key]);
	const current = state.key === key ? state : { key, data: peek<T>(key), error: null };
	// 手元で直したとき（消した・足したなど）に、出しているものと置き場の両方を変える
	const update = (next: T) => {
		put(key, next);
		setState({ key, data: next, error: null });
	};
	// 下に引っぱって更新したとき。手元の分は出したまま、読み直して差し替える
	const reload = () => {
		running.delete(key);
		return fetchCached(key, load).then(
			(data) => setState({ key, data, error: null }),
			() => undefined,
		);
	};
	return { data: current.data, error: current.error, update, reload };
};

// 一覧で見た曲。曲のページを開いたとき、曲名・ジャケット・長さを先に出すのに使う
const seen = new Map<string, Song>();
export const rememberSongs = (list: Song[]) => {
	for (const s of list) seen.set(s.id, s);
};
export const seenSong = (id: string) => seen.get(id);
