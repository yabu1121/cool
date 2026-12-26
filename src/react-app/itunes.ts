import type { Song } from "./api";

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

// 曲の情報をまとめて引く。渡した番号の順に並べて返す
export const lookupManyItunes = async (ids: string[]) => {
	if (ids.length === 0) return [];
	const found = new Map((await get("lookup", { id: ids.join(",") })).map((s) => [s.id, s]));
	return ids.map((id) => found.get(id)).filter((s): s is Song => s !== undefined);
};

export const lookupItunes = async (id: string) => (await get("lookup", { id }))[0] ?? null;

// アーティストの曲（Apple Music にあるもの）。最初の1件はアーティストそのものなので、曲だけ残る
export const artistSongsItunes = (artistId: string, signal?: AbortSignal) => get("lookup", { id: artistId, entity: "song", limit: "200" }, signal);
