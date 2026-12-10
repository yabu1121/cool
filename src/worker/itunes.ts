export type ItunesSong = {
	id: string;
	title: string;
	artistId: string;
	artistName: string;
	albumName: string | null;
	artworkUrl: string | null;
	storeUrl: string | null;
	durationMs: number | null;
};

type ItunesTrack = {
	wrapperType?: string;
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

const BASE = "https://itunes.apple.com";
const CACHE_SECONDS = 60 * 60;

const toSong = (t: ItunesTrack): ItunesSong | null => {
	if (t.kind !== "song" || !t.trackId || !t.trackName || !t.artistId || !t.artistName) {
		return null;
	}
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

const fetchItunes = async (url: string): Promise<ItunesTrack[]> => {
	const cache = caches.default;
	const key = new Request(url);
	const hit = await cache.match(key);
	const res = hit ?? (await fetch(url, { headers: { "User-Agent": "cool/1.0 (+https://cool.y4bu.net)", Accept: "application/json" } }));
	if (!res.ok) {
		throw new Error(`itunes ${res.status}`);
	}
	if (!hit) {
		const copy = new Response(res.clone().body, res);
		copy.headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}`);
		await cache.put(key, copy);
	}
	const data = (await res.json()) as { results?: ItunesTrack[] };
	return data.results ?? [];
};

export const searchSongs = async (term: string): Promise<ItunesSong[]> => {
	const params = new URLSearchParams({
		term,
		country: "JP",
		lang: "ja_jp",
		media: "music",
		entity: "song",
		limit: "20",
	});
	const tracks = await fetchItunes(`${BASE}/search?${params}`);
	return tracks.map(toSong).filter((s): s is ItunesSong => s !== null);
};

export const lookupSong = async (id: string): Promise<ItunesSong | null> => {
	const params = new URLSearchParams({ id, country: "JP", lang: "ja_jp" });
	const tracks = await fetchItunes(`${BASE}/lookup?${params}`);
	return tracks.map(toSong).find((s) => s !== null) ?? null;
};
