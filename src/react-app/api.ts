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
	{ id: "cool", label: "カッケー！", icon: "M13 2.5L5 13.5h6l-1 8 8-11h-6z", bg: "#FFD84D", fg: "#2A323D", fill: true },
	{
		id: "shimiru",
		label: "シミル〜",
		icon: "M12 3c3.6 4.6 6.2 7.9 6.2 11.2a6.2 6.2 0 0 1-12.4 0C5.8 10.9 8.4 7.6 12 3z",
		bg: "#BFE3F6",
		fg: "#1B6E9E",
		fill: true,
	},
	{ id: "agaru", label: "アガる！", icon: "M12 20V5M5.5 11.5L12 5l6.5 6.5", bg: "#FFD3C2", fg: "#B2441E", fill: false },
	{
		id: "toriha",
		label: "トリハダ",
		icon: "M7 8.5a1.6 1.6 0 1 0 .01 0M12.5 6.5a1.6 1.6 0 1 0 .01 0M17 10a1.6 1.6 0 1 0 .01 0M9 14a1.6 1.6 0 1 0 .01 0M15 16a1.6 1.6 0 1 0 .01 0",
		bg: "#E3DAF5",
		fg: "#5B3F99",
		fill: true,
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

export type Me = {
	user: { name: string; email: string; image: string | null } | null;
	deletion: { purgeAt: string } | null;
	reacted: MeMoment[];
	mine: MeMoment[];
};

export type Contact = { id: number; body: string; replyTo: string; done: boolean; createdAt: string };

export const REPORT_REASONS = ["関係ない内容", "悪口・嫌がらせ", "歌詞の書き写し", "宣伝・スパム", "その他"] as const;

export type Period = "week" | "month" | "all";

export type MomentRanking = { since: string | null; moments: (FeedMoment & { periodLikes: number })[] };

export type SongRanking = {
	since: string | null;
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

const sendJson = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

export const api = {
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
		request<{ moment: Moment; editToken: string }>(`/api/songs/${id}/moments`, sendJson("POST", { ...input, deviceId: deviceId() })),
	remove: (momentId: number, token?: string) => request<{ ok: true }>(`/api/moments/${momentId}`, sendJson("DELETE", token ? { token } : {})),
	deleteAccount: (reasons: string[], note: string) =>
		request<{ ok: true; purgeAt: string }>("/api/me/delete", sendJson("POST", { confirm: true, reasons, note })),
	cancelDelete: () => request<{ ok: true }>("/api/me/delete/cancel", sendJson("POST", {})),
	claim: () => request<{ ok: true }>("/api/me/claim", sendJson("POST", { deviceId: deviceId() })),
	authConfig: () => request<{ google: boolean }>("/api/auth-config"),
	edit: (momentId: number, token: string, body: string) => request<{ moment: Moment }>(`/api/moments/${momentId}`, sendJson("PATCH", { token, body })),
	react: (momentId: number, kind: Reaction, on: boolean) =>
		request<{ reactions: ReactionCounts }>(`/api/moments/${momentId}/reactions`, sendJson(on ? "POST" : "DELETE", { deviceId: deviceId(), kind })),
	moment: (momentId: string) => request<{ moment: Moment; song: Song }>(`/api/moments/${momentId}`),
	me: () => request<Me>(`/api/me?deviceId=${encodeURIComponent(deviceId())}`),
	rankMoments: (period: Period, kind: Kind | "all") => request<MomentRanking>(`/api/ranking?type=moments&period=${period}&kind=${kind}`),
	rankSongs: (period: Period, kind: Kind | "all") => request<SongRanking>(`/api/ranking?type=songs&period=${period}&kind=${kind}`),
	songs: (sort: "new" | "popular", kind?: Kind) => request<{ songs: SongSummary[] }>(`/api/songs?sort=${sort}${kind ? `&kind=${kind}` : ""}`),
	report: (momentId: number, reason: string) => request<{ ok: true }>(`/api/moments/${momentId}/report`, sendJson("POST", { reason })),
	contact: (body: string, replyTo: string) => request<{ ok: true }>("/api/contact", sendJson("POST", { body, replyTo })),
	adminContacts: (token: string) => request<{ items: Contact[] }>("/api/admin/contacts", { headers: { Authorization: `Bearer ${token}` } }),
	adminContactDone: (token: string, id: number, done: boolean) =>
		request<{ id: number; done: boolean }>(`/api/admin/contacts/${id}`, {
			...sendJson("POST", { done }),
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

const KIND_TAGS: Partial<Record<Kind, string>> = {
	guitar: "ギターソロ",
	bass: "ベース",
	drums: "ドラム",
	riff: "ギターリフ",
	vocal: "歌声",
	lyrics: "歌詞",
};

const asTag = (v: string) => v.replace(/[^\p{L}\p{N}_]/gu, "");

export const shareTags = (artistName: string, kind: Kind) =>
	["cool_music", "おすすめ曲", asTag(artistName), KIND_TAGS[kind]]
		.filter((t): t is string => !!t)
		.map((t) => `#${t}`)
		.join(" ");

const SHARE_LINES: [string, string][] = [
	["がおすすめ！", "みんなの「カッケー区間」も教えて！"],
	["ここ聴いて！", "あなたの「カッケー区間」も教えて！"],
	["が好きすぎる", "みんなの推し区間はどこ？"],
	["を何回も聴いてる", "あなたの好きな区間も教えて！"],
];

export const shareText = (song: Pick<Song, "title" | "artistName">, m: { seconds: number; endSeconds: number; kind: Kind }) => {
	const [lead, ask] = SHARE_LINES[Math.floor(Math.random() * SHARE_LINES.length)];
	return `「${song.title}」${song.artistName}\n${clock(m.seconds)}〜${clock(m.endSeconds)} ${lead}\n\n${ask}\n${shareTags(song.artistName, m.kind)}`;
};
