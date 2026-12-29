import { forget } from "./cache";
import { lookupItunes, searchItunes, searchListedItunes } from "./itunes";

export type Song = {
	id: string;
	title: string;
	artistId: string;
	artistName: string;
	albumName: string | null;
	artworkUrl: string | null;
	storeUrl: string | null;
	durationMs: number | null;
	youtubeId?: string | null;
};

export const KINDS = [
	{ id: "guitar", label: "ギターソロ" },
	{ id: "bass", label: "ベース" },
	{ id: "drums", label: "ドラム" },
	{ id: "lyrics", label: "歌詞が刺さる" },
	{ id: "vocal", label: "声" },
	{ id: "intro", label: "イントロ" },
	{ id: "riff", label: "リフ" },
] as const;

export const REACTIONS = [
	{ id: "cool", label: "カッケー！", bg: "#FFD84D", fg: "#2A323D" },
	{
		id: "shimiru",
		label: "シミル〜",
		bg: "#BFE3F6",
		fg: "#1B6E9E",
	},
	{ id: "agaru", label: "アガる！", bg: "#FFD3C2", fg: "#B2441E" },
	{
		id: "toriha",
		label: "トリハダ",
		bg: "#E3DAF5",
		fg: "#5B3F99",
	},
] as const;

export type Reaction = (typeof REACTIONS)[number]["id"];
export type ReactionCounts = Record<Reaction, number>;

export type Kind = (typeof KINDS)[number]["id"];

export const kindOf = (id: string) => KINDS.find((k) => k.id === id) ?? KINDS[0];

export type Moment = {
	id: number;
	songId: string;
	seconds: number;
	endSeconds: number;
	youtubeId?: string | null;
	kind: Kind;
	body: string;
	likes: number;
	authorKey: string | null;
	createdAt: string;
	reactions?: ReactionCounts;
};

export type FeedMoment = Moment & { song: Song };
export type FeedList = { moments: FeedMoment[]; next?: string | null };

export type VideoKind = "official" | "live" | "cover" | "other";

export type Video = { youtubeId: string; title: string; channel: string; seconds: number | null; views: number | null; kind: VideoKind };

export type SongDetail = { song: Song; videos?: Video[]; moments: Moment[]; ownIds?: number[] };

export type ListedSong = {
	title: string;
	artist: string;
	query: string;
};

export type Resolved = {
	youtubeId: string;
	start: number | null;
	video: { title: string; channel: string };
	query: string;
	// 1本の動画に並んだ曲。1曲だけの動画では空
	listed?: ListedSong[];
	candidates: Song[];
};

export type SongSummary = {
	song: Song;
	total: number;
	score: number;
	kinds: Partial<Record<Kind, number>>;
	top: Moment;
	marks: { seconds: number; endSeconds: number; kind: Kind }[];
};

export type MeMoment = FeedMoment & { kinds?: Reaction[]; at?: string };

// コレクションの「自分の棚」（ログインしている人だけ）
export type Shelf = { id: string; name: string; songs: Song[] };

export type Me = {
	user: { name: string; email: string; image: string | null } | null;
	deletion: { purgeAt: string } | null;
	reacted: MeMoment[];
	mine: MeMoment[];
};

export type NoticeKind = "reaction" | "ranking" | "admin";

export type Notice = {
	id: number;
	kind: NoticeKind;
	title: string;
	body: string;
	createdAt: string;
	read: boolean;
	momentId?: number;
	song?: { id: string; title: string; artworkUrl: string | null };
	seconds?: number;
	endSeconds?: number;
	reactions?: ReactionCounts;
	rank?: number;
	release?: string;
};

export type Release = { version: string; title: string; items: string[]; publishedAt: string };

export const REPORT_REASONS = ["関係ない内容", "悪口・嫌がらせ", "歌詞の書き写し", "宣伝・スパム", "その他"] as const;

export type Period = "week" | "month" | "all";

export type MomentRanking = { since: string | null; hasMore?: boolean; moments: (FeedMoment & { periodLikes: number })[] };

export type SongRanking = {
	since: string | null;
	hasMore?: boolean;
	songs: { song: Song; posts: number; likes: number; score: number; sample: Moment | null }[];
};

const DEVICE_KEY = "cool:device";

let unsavedId: string | null = null;

export const deviceId = () => {
	try {
		let id = localStorage.getItem(DEVICE_KEY);
		if (!id) {
			id = unsavedId ?? crypto.randomUUID();
			localStorage.setItem(DEVICE_KEY, id);
		}
		return id;
	} catch {
		// 保存できないブラウザでは、開いている間だけ同じ番号を使う
		unsavedId ??= crypto.randomUUID();
		return unsavedId;
	}
};

// 圏外などで届かなかったとき、ブラウザの英語の文（Failed to fetch）をそのまま出さない
const send = (path: string, init?: RequestInit) =>
	fetch(path, init).catch((e: unknown) => {
		if (e instanceof DOMException && e.name === "AbortError") throw e;
		throw new Error("通信できませんでした。電波のよいところで、もう一度試してください");
	});

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
	const res = await send(path, init);
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error((data as { error?: string }).error ?? "通信に失敗しました");
	}
	return data as T;
};

// 切り抜きを足した・消した・直したあとは、手元に置いた一覧を捨てて読み直させる
const changed = <T>(p: Promise<T>) =>
	p.then((r) => {
		forget("feed:", "rank:", "songs:", "me");
		return r;
	});

const sendJson = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

export const api = {
	shelves: () => request<{ shelves: Shelf[] }>("/api/shelves"),
	createShelf: (name: string) => request<{ shelf: Shelf }>("/api/shelves", sendJson("POST", { name })),
	renameShelf: (id: string, name: string) => request<{ shelf: Shelf }>(`/api/shelves/${id}`, sendJson("PATCH", { name })),
	deleteShelf: (id: string) => request<{ ok: true }>(`/api/shelves/${id}`, { method: "DELETE" }),
	// 中身と並びを丸ごと置き換える（置く・並べ替える・外す）
	setShelfSongs: (id: string, songIds: string[]) => request<{ shelf: Shelf }>(`/api/shelves/${id}/songs`, sendJson("PUT", { songIds })),
	search: async (q: string, signal?: AbortSignal) => {
		try {
			return { songs: await searchItunes(q, signal) };
		} catch (e) {
			if (signal?.aborted) throw e;
			return request<{ songs: Song[] }>(`/api/search?q=${encodeURIComponent(q)}`, { signal });
		}
	},
	// before に前の返事の next を渡すと、その続きを読む（最後まで読んだら next は null）
	feed: (before?: string) => request<FeedList>(`/api/moments${before ? `?before=${before}` : ""}`),
	song: async (id: string, known?: Song) => {
		const res = await send(`/api/songs/${id}`);
		if (res.status === 502) {
			const song = known?.id === id ? known : await lookupItunes(id).catch(() => null);
			if (song) await request<{ ok: true }>("/api/songs", sendJson("POST", { song }));
			return request<SongDetail | { redirect: string }>(`/api/songs/${id}`);
		}
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error((data as { error?: string }).error ?? "通信に失敗しました");
		return data as SongDetail | { redirect: string };
	},
	resolve: async (url: string) => {
		const r = await request<Resolved>("/api/resolve", sendJson("POST", { url }));
		if (r.candidates.length > 0 || !r.query) return r;
		const listed = await searchListedItunes(r.listed ?? []);
		const found = listed.length > 0 ? listed : await searchItunes(r.query).catch(() => []);
		return { ...r, candidates: found.slice(0, 8).map((s) => ({ ...s, youtubeId: null })) };
	},
	saveSong: (song: Song) => request<{ ok: true }>("/api/songs", sendJson("POST", { song })),
	setYoutube: (id: string, url: string) => request<{ youtubeId: string; video: Video }>(`/api/songs/${id}/youtube`, sendJson("PUT", { url })),
	mark: (id: string, input: { seconds: number; endSeconds: number; kind: Kind; body?: string; youtubeId?: string | null }) =>
		changed(request<{ moment: Moment; editToken: string }>(`/api/songs/${id}/moments`, sendJson("POST", { ...input, deviceId: deviceId() }))),
	remove: (momentId: number, token?: string) => changed(request<{ ok: true }>(`/api/moments/${momentId}`, sendJson("DELETE", token ? { token } : {}))),
	deleteAccount: (reasons: string[], note: string) =>
		request<{ ok: true; purgeAt: string }>("/api/me/delete", sendJson("POST", { confirm: true, reasons, note })),
	cancelDelete: () => request<{ ok: true }>("/api/me/delete/cancel", sendJson("POST", {})),
	claim: () => changed(request<{ ok: true }>("/api/me/claim", sendJson("POST", { deviceId: deviceId() }))),
	authConfig: () => request<{ google: boolean; apple: boolean }>("/api/auth-config"),
	notices: (kind: "all" | "you" | "admin") =>
		request<{ items: Notice[]; unread: number }>(`/api/notices?deviceId=${encodeURIComponent(deviceId())}&kind=${kind}`),
	unread: () => request<{ unread: number }>(`/api/notices/unread?deviceId=${encodeURIComponent(deviceId())}`),
	readNotices: (ids?: number[]) => request<{ ok: true; unread: number }>("/api/notices/read", sendJson("POST", { deviceId: deviceId(), ids })),
	hideNotice: (id: number) => request<{ ok: true; unread: number }>("/api/notices/hide", sendJson("POST", { deviceId: deviceId(), id })),
	releases: () => request<{ releases: Release[] }>("/api/releases"),
	edit: (momentId: number, token: string, body: string) => changed(request<{ moment: Moment }>(`/api/moments/${momentId}`, sendJson("PATCH", { token, body }))),
	react: (momentId: number, kind: Reaction, on: boolean) =>
		request<{ reactions: ReactionCounts }>(`/api/moments/${momentId}/reactions`, sendJson(on ? "POST" : "DELETE", { deviceId: deviceId(), kind })),
	moment: (momentId: string) => request<{ moment: Moment; song: Song }>(`/api/moments/${momentId}`),
	me: () => request<Me>(`/api/me?deviceId=${encodeURIComponent(deviceId())}`),
	// offset を付けると、その順位から続きを読む（100位まで）
	rankMoments: (period: Period, kind: Kind | "all", offset = 0) =>
		request<MomentRanking>(`/api/ranking?type=moments&period=${period}&kind=${kind}${offset ? `&offset=${offset}` : ""}`),
	rankSongs: (period: Period, kind: Kind | "all", offset = 0) =>
		request<SongRanking>(`/api/ranking?type=songs&period=${period}&kind=${kind}${offset ? `&offset=${offset}` : ""}`),
	artist: (id: string) =>
		request<{ artist: { id: string; name: string } | null; songs: SongSummary[]; others: Song[] }>(`/api/artists/${encodeURIComponent(id)}`),
	songs: (sort: "new" | "popular", kind?: Kind, offset = 0) =>
		request<{ songs: SongSummary[]; total: number }>(`/api/songs?sort=${sort}${kind ? `&kind=${kind}` : ""}${offset > 0 ? `&offset=${offset}` : ""}`),
	popularSongs: () => request<{ ids: string[] }>("/api/popular-songs"),
	report: (momentId: number, reason: string) => request<{ ok: true }>(`/api/moments/${momentId}/report`, sendJson("POST", { reason })),
	contact: (body: string, replyTo: string) => request<{ ok: true }>("/api/contact", sendJson("POST", { body, replyTo })),
};

export const clock = (seconds: number) => {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const timeAgo = (iso: string) => {
	const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
	if (sec < 60) return "たった今";
	if (sec < 3600) return `${Math.floor(sec / 60)}分前`;
	if (sec < 86400) return `${Math.floor(sec / 3600)}時間前`;
	return `${Math.floor(sec / 86400)}日前`;
};

export const isYoutubeLink = (v: string) => /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(v.trim());

export const clipUrl = (momentId: number) => `${location.origin}/c/${momentId}`;

export const songLength = (song: Song) => (song.durationMs ? Math.ceil(song.durationMs / 1000) : 300);

// 曲のページ（聴く画面）を、その区間から流して開く
export const momentPath = (songId: string, start: number, end: number, video?: string | null) =>
	`/songs/${songId}?t=${start}&e=${end}${video ? `&v=${video}` : ""}`;

// 切り抜く画面。動画と始まりの位置を渡せる
export const cutPath = (songId: string, video?: string | null, start?: number | null) => {
	const q = new URLSearchParams();
	if (start !== undefined && start !== null) q.set("t", String(start));
	if (video) q.set("v", video);
	return `/songs/${songId}/cut${q.size > 0 ? `?${q}` : ""}`;
};

// 共有の文。書いた一言が先頭、そのあと曲名とアーティスト。ハッシュタグは cool のものだけ（こちらで探せるように）
export const shareText = (song: Pick<Song, "title" | "artistName">, m: { seconds: number; endSeconds: number; body?: string | null }) => {
	const head = `${song.title} / ${song.artistName}`;
	const body = m.body?.trim();
	return body ? `${body}\n${head} #cool_music` : `${head} の ${clock(m.seconds)}〜${clock(m.endSeconds)} #cool_music`;
};

// 友だちに直接送る文。人に見せる投稿ではないので、ハッシュタグは付けない
export const friendText = (song: Pick<Song, "title">, m: { seconds: number }) => `ここ聴いて！「${song.title}」${clock(m.seconds)}`;

// LINE で相手を選ぶ画面。LINE のアプリはスマホにしかないので、パソコンでは LINE の共有のページを開く。
// 送るリンクは、LINE の中のブラウザではなく Safari などで開かせる（cool のアプリが入っていればアプリで開けるように）
export const lineShareUrl = (momentId: number, text: string, wide: boolean) => {
	const url = `${clipUrl(momentId)}?openExternalBrowser=1`;
	return wide
		? `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`
		: `https://line.me/R/share?text=${encodeURIComponent(`${text}\n${url}`)}`;
};

// 音楽アプリで開くリンク。曲のリンクを持っているのは Apple Music だけなので、ほかは曲名での検索を開く
export const musicApps = (song: Pick<Song, "title" | "artistName" | "storeUrl">) => {
	const q = encodeURIComponent(`${song.title} ${song.artistName}`);
	return [
		...(song.storeUrl ? [{ label: "Apple Music" as const, url: song.storeUrl }] : []),
		{ label: "Spotify" as const, url: `https://open.spotify.com/search/${q}` },
		{ label: "YouTube Music" as const, url: `https://music.youtube.com/search?q=${q}` },
	];
};
