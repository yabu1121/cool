import { useState } from "react";
import { api, type Kind, type SongSummary } from "./api";
import { peek, rememberSongs, useCached } from "./cache";

type Sort = "new" | "popular";

// read はサーバーから読んだ数。重なって届いた曲は外すので、songs の数とは違うことがある
type SongList = { songs: SongSummary[]; total: number; read: number };

const EMPTY: SongList = { songs: [], total: 0, read: 0 };

const readNext = async (list: SongList, sort: Sort, kind?: Kind): Promise<SongList> => {
	const page = await api.songs(sort, kind, list.read);
	rememberSongs(page.songs.map((s) => s.song));
	// 読んでいる間に順番が変わると、同じ曲がまた届く
	const have = new Set(list.songs.map((s) => s.song.id));
	return {
		songs: [...list.songs, ...page.songs.filter((s) => !have.has(s.song.id))],
		total: page.total,
		read: page.songs.length > 0 ? list.read + page.songs.length : page.total,
	};
};

// 少なくとも count 曲ぶんを、頭から読む
const readUntil = async (count: number, sort: Sort, kind?: Kind) => {
	let list = await readNext(EMPTY, sort, kind);
	while (list.read < Math.min(count, list.total)) list = await readNext(list, sort, kind);
	return list;
};

// cool で切り抜かれた全部の曲。種類ごとの数と、検索で切り抜かれた曲かどうかを見るのに使う
export const useAllSongs = () => useCached("songs:all", () => readUntil(Infinity, "popular"));

// 「曲を探す」の一覧。下まで来たら続きを足す
export const useSongList = (sort: Sort, kind?: Kind) => {
	const key = `songs:${sort}:${kind ?? ""}`;
	// 読み直すときは、前に見ていたところまで読む（曲のページから戻ったとき、一覧が短くならないように）
	const listed = useCached(key, () => readUntil(peek<SongList>(key)?.read ?? 0, sort, kind));
	const [more, setMore] = useState<{ key: string; state: "loading" | "failed" } | null>(null);
	const state = more?.key === key ? more.state : null;
	const list = listed.data;
	const loadMore = () => {
		if (!list || list.read >= list.total || state === "loading") return;
		setMore({ key, state: "loading" });
		readNext(list, sort, kind).then(
			(next) => {
				listed.update(next);
				setMore((m) => (m?.key === key ? null : m));
			},
			() => setMore((m) => (m?.key === key ? { key, state: "failed" } : m)),
		);
	};
	return { list, error: listed.error, reload: listed.reload, hasMore: !!list && list.read < list.total, failed: state === "failed", loadMore };
};
