import { forget } from "./cache";
import { lookupItunes, searchItunes } from "./itunes";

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

export type VideoKind = "official" | "live" | "cover" | "other";

export type Video = { youtubeId: string; title: string; channel: string; seconds: number | null; views: number | null; kind: VideoKind };

export type SongDetail = { song: Song; videos?: Video[]; moments: Moment[]; ownIds?: number[] };

export type Resolved = {
	youtubeId: string;
	start: number | null;
	video: { title: string; channel: string };
	query: string;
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

export type ReportItem = Moment & {
	hidden: boolean;
	song: Song;
	reports: number;
	lastReportAt: string;
	reasons: Record<string, number>;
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

export type Contact = { id: number; body: string; replyTo: string; done: boolean; createdAt: string };

export const REPORT_REASONS = ["関係ない内容", "悪口・嫌がらせ", "歌詞の書き写し", "宣伝・スパム", "その他"] as const;

export type Period = "week" | "month" | "all";

export type MomentRanking = { since: string | null; hasMore?: boolean; moments: (FeedMoment & { periodLikes: number })[] };

export type SongRanking = {
	since: string | null;
	hasMore?: boolean;
	songs: { song: Song; posts: number; likes: number; score: number; sample: Moment | null }[];
};

const DEVICE_KEY = "cool:device";

export const deviceId = () => {
	let id = localStorage.getItem(DEVICE_KEY);
	if (!id) {
		id = crypto.randomUUID();
		localStorage.setItem(DEVICE_KEY, id);
	}
	return id;
};

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
	const res = await fetch(path, init);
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
	feed: () => request<{ moments: FeedMoment[] }>("/api/moments"),
	song: async (id: string, known?: Song) => {
		const res = await fetch(`/api/songs/${id}`);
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
		const found = await searchItunes(r.query).catch(() => []);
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
	songs: (sort: "new" | "popular", kind?: Kind) => request<{ songs: SongSummary[] }>(`/api/songs?sort=${sort}${kind ? `&kind=${kind}` : ""}`),
	report: (momentId: number, reason: string) => request<{ ok: true }>(`/api/moments/${momentId}/report`, sendJson("POST", { reason })),
	contact: (body: string, replyTo: string) => request<{ ok: true }>("/api/contact", sendJson("POST", { body, replyTo })),
	adminContacts: (token: string) => request<{ items: Contact[] }>("/api/admin/contacts", { headers: { Authorization: `Bearer ${token}` } }),
	adminContactDone: (token: string, id: number, done: boolean) =>
		request<{ id: number; done: boolean }>(`/api/admin/contacts/${id}`, {
			...sendJson("POST", { done }),
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
		}),
	adminNotices: (token: string) => request<{ items: Notice[] }>("/api/admin/notices", { headers: { Authorization: `Bearer ${token}` } }),
	adminPostNotice: (token: string, title: string, body: string) =>
		request<{ item: Notice }>("/api/admin/notices", {
			...sendJson("POST", { title, body }),
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
		}),
	adminDeleteNotice: (token: string, id: number) =>
		request<{ ok: true }>(`/api/admin/notices/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
	adminPostRelease: (token: string, version: string, title: string, items: string[]) =>
		request<{ ok: true }>("/api/admin/releases", {
			...sendJson("POST", { version, title, items }),
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
		}),
	adminReports: (token: string) => request<{ items: ReportItem[] }>("/api/admin/reports", { headers: { Authorization: `Bearer ${token}` } }),
	adminHide: (token: string, momentId: number, hidden: boolean) =>
		request<{ id: number; hidden: boolean }>(`/api/admin/moments/${momentId}`, {
			...sendJson("POST", { hidden }),
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
		}),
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

export const parseClock = (v: string): number | null => {
	const m = v.trim().match(/^(\d{1,2})[:：](\d{1,2})$/);
	if (!m) return /^\d{1,4}$/.test(v.trim()) ? Number(v.trim()) : null;
	const sec = Number(m[2]);
	return sec < 60 ? Number(m[1]) * 60 + sec : null;
};

export const clipUrl = (momentId: number) => `${location.origin}/c/${momentId}`;

export const songLength = (song: Song) => (song.durationMs ? Math.ceil(song.durationMs / 1000) : 300);

export const momentPath = (songId: string, start: number, end?: number, video?: string | null) =>
	`/songs/${songId}?t=${start}${end !== undefined ? `&e=${end}` : ""}${video ? `&v=${video}` : ""}`;

// 共有の文。書いた一言が先頭、そのあと曲名とアーティスト。ハッシュタグは cool のものだけ（こちらで探せるように）
export const shareText = (song: Pick<Song, "title" | "artistName">, m: { seconds: number; endSeconds: number; body?: string | null }) => {
	const head = `${song.title} / ${song.artistName}`;
	const body = m.body?.trim();
	return body ? `${body}\n${head} #cool_music` : `${head} の ${clock(m.seconds)}〜${clock(m.endSeconds)} #cool_music`;
};
