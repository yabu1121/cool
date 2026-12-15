import { type RefObject, useEffect, useState } from "react";
import { api, isYoutubeLink, type Song } from "./api";

const VERSION = /\s*[(（[［【][^)）\]］】]*[)）\]］】]\s*$/;

const titleKey = (title: string) => (title.replace(VERSION, "").trim() || title).normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export const oneEach = (songs: Song[]) => {
	const groups = new Map<string, Song[]>();
	for (const s of songs) {
		const key = `${s.artistId}:${titleKey(s.title)}`;
		groups.set(key, [...(groups.get(key) ?? []), s]);
	}
	return [...groups.values()].map((list) => list.find((s) => !VERSION.test(s.title)) ?? list[0]);
};

// Apple は同じ回線から検索が続くと数分断るので、打ち終わってから送る。
// 変換中（「でk」「よあ」など）はまだ打っている途中なので長めに待つ。確定しないまま待つ人もいるので、止めはしない。
// 待っている間は「探しています…」を出し、反応がないように見せない。
const TYPING_PAUSE_MS = 500;
const COMPOSING_PAUSE_MS = 700;

// 打ち終わってから Apple に探しに行く。結果は語ごとに持ち、今の語のものだけを返す
export const useSongSearch = (term: string, composing: RefObject<boolean>) => {
	const isLink = isYoutubeLink(term);
	const [found, setFound] = useState<{ term: string; songs: Song[]; error: string | null }>({
		term: "",
		songs: [],
		error: null,
	});
	useEffect(() => {
		if (term.length === 0 || isLink) return;
		const ctrl = new AbortController();
		const timer = setTimeout(
			() => {
				api
					.search(term, ctrl.signal)
					.then((r) => setFound({ term, songs: r.songs, error: null }))
					.catch((e: Error) => {
						if (e.name !== "AbortError") setFound({ term, songs: [], error: e.message });
					});
			},
			composing.current ? COMPOSING_PAUSE_MS : TYPING_PAUSE_MS,
		);
		return () => {
			clearTimeout(timer);
			ctrl.abort();
		};
	}, [term, isLink, composing]);
	const current = term.length > 0 && !isLink && found.term === term ? found : null;
	return { isLink, current, searching: term.length > 0 && !isLink && !current };
};
