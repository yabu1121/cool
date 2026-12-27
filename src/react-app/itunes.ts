import type { ListedSong, Song } from "./api";

export const VERSION = /\s*[(（[［【][^)）\]］】]*[)）\]］】]\s*$/;

export const titleKey = (title: string) => (title.replace(VERSION, "").trim() || title).normalize("NFKC").toLowerCase().replace(/\s+/g, "");

type Track = {
	kind?: string;
	trackId?: number;
	trackName?: string;
	artistId?: number;
	artistName?: string;
	collectionName?: string;
	artworkUrl100?: string;
	trackViewUrl?: string;
	trackTimeMillis?: number;
};

const toSong = (t: Track): Song | null => {
	if (t.kind !== "song" || !t.trackId || !t.trackName || !t.artistId || !t.artistName) return null;
	return {
		id: String(t.trackId),
		title: t.trackName,
		artistId: String(t.artistId),
		artistName: t.artistName,
		albumName: t.collectionName ?? null,
		artworkUrl: t.artworkUrl100?.replace("100x100bb", "300x300bb") ?? null,
		storeUrl: t.trackViewUrl ?? null,
		durationMs: t.trackTimeMillis ?? null,
	};
};

const get = async (path: string, params: Record<string, string>, signal?: AbortSignal) => {
	const res = await fetch(`https://itunes.apple.com/${path}?${new URLSearchParams({ country: "JP", lang: "ja_jp", ...params })}`, { signal });
	if (!res.ok) throw new Error(`itunes ${res.status}`);
	const data = (await res.json()) as { results?: Track[] };
	return (data.results ?? []).map(toSong).filter((s): s is Song => s !== null);
};

export const searchItunes = (term: string, signal?: AbortSignal) => get("search", { term, entity: "song", limit: "20" }, signal);

// 1本の動画に並んだ曲を1曲ずつ探し、並び順に返す。曲名が同じものだけを残し、動画のアーティストの曲を先に選ぶ
export const searchListedItunes = async (listed: ListedSong[]) => {
	const picked = await Promise.all(
		listed.map(async ({ title, artist, query }) => {
			const found = await searchItunes(query).catch((): Song[] => []);
			const same = found.filter((s) => titleKey(s.title) === titleKey(title));
			const own = same.filter((s) => titleKey(s.artistName) === titleKey(artist));
			const pool = own.length > 0 ? own : same;
			return pool.find((s) => !VERSION.test(s.title)) ?? pool[0];
		}),
	);
	const songs = picked.filter((s): s is Song => s !== undefined);
	return [...new Map(songs.map((s) => [s.id, s])).values()];
};

// 曲の情報をまとめて引く。渡した番号の順に並べて返す
export const lookupManyItunes = async (ids: string[]) => {
	if (ids.length === 0) return [];
	const found = new Map((await get("lookup", { id: ids.join(",") })).map((s) => [s.id, s]));
	return ids.map((id) => found.get(id)).filter((s): s is Song => s !== undefined);
};

export const lookupItunes = async (id: string) => (await get("lookup", { id }))[0] ?? null;

// アーティストの曲（Apple Music にあるもの）。最初の1件はアーティストそのものなので、曲だけ残る
export const artistSongsItunes = (artistId: string, signal?: AbortSignal) => get("lookup", { id: artistId, entity: "song", limit: "200" }, signal);
