const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export const isYoutubeId = (v: string) => YOUTUBE_ID.test(v);

const parseStart = (raw: string | null): number | null => {
	if (!raw) return null;
	if (/^\d+s?$/.test(raw)) return Number.parseInt(raw, 10);
	const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
	if (!m || (!m[1] && !m[2] && !m[3])) return null;
	return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
};

export const parseYoutubeLink = (input: string): { id: string; start: number | null } | null => {
	const raw = input.trim();
	if (YOUTUBE_ID.test(raw)) return { id: raw, start: null };
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	const host = url.hostname.replace(/^(www|m|music)\./, "");
	let id: string | null = null;
	if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
	if (host === "youtube.com") {
		if (url.pathname === "/watch") id = url.searchParams.get("v");
		else {
			const [, kind, value] = url.pathname.split("/");
			if (kind === "shorts" || kind === "embed" || kind === "live") id = value ?? null;
		}
	}
	if (!id || !YOUTUBE_ID.test(id)) return null;
	return { id, start: parseStart(url.searchParams.get("t") ?? url.searchParams.get("start")) };
};

export type VideoInfo = { title: string; channel: string };

export const fetchVideoInfo = async (id: string): Promise<VideoInfo | null> => {
	const target = `https://www.youtube.com/watch?v=${id}`;
	const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target)}`, {
		cf: { cacheTtl: 60 * 60 * 24, cacheEverything: true },
	});
	if (!res.ok) return null;
	const data = (await res.json()) as { title?: string; author_name?: string };
	return data.title ? { title: data.title, channel: data.author_name ?? "" } : null;
};

const NOISE = [
	/【[^】]*】/g,
	/\[[^\]]*\]/g,
	/\((?:[^)]*(?:official|music|video|mv|audio|lyric|live|ver|version)[^)]*)\)/gi,
	/（[^）]*(?:MV|PV|公式|ver|Version)[^）]*）/gi,
	/\b(?:official\s+)?(?:music\s+video|lyric\s+video|audio|mv|pv|video)\b/gi,
	/-\s*topic$/i,
];

export const songQueryFromVideo = ({ title, channel }: VideoInfo): string => {
	let t = title;
	for (const re of NOISE) t = t.replace(re, " ");
	t = t
		.replace(/["“”「」『』]/g, " ")
		.replace(/\s*[/／|｜]\s*/g, " ")
		.replace(/\s+-\s+/g, " ");
	const artist = channel
		.replace(/\s*-\s*Topic$/i, "")
		.replace(/\s*(official|公式).*$/i, "")
		.trim();
	const cleaned = t.replace(/\s+/g, " ").trim();
	if (artist && !cleaned.toLowerCase().includes(artist.toLowerCase())) return `${artist} ${cleaned}`.trim();
	return cleaned;
};

const squash = (v: string) => v.toLowerCase().replace(/[\s・._-]/g, "");
const NOT_ORIGINAL = /cover|カバー|歌ってみた|弾いてみた|叩いてみた|reaction|リアクション|反応|解説|karaoke|カラオケ|instrumental|piano|ピアノ|lyrics?|歌詞/i;
const LIVE = /\blive\b|ライブ/i;

type SearchItem = { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } };

const norm = (v: string) =>
	v
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, "&")
		.normalize("NFKC")
		.toLowerCase();
const baseTitle = (title: string) =>
	norm(title)
		.replace(/\s*[(（[【].*$/, "")
		.replace(/\s+-\s+.*$/, "")
		.trim() || norm(title);

export const titleMatches = (videoTitle: string, title: string, artist: string) => {
	const t = squash(baseTitle(title));
	if (!t) return false;
	const vt = norm(videoTitle);
	if (t.length > 3) return squash(vt).includes(t);
	let rest = vt;
	for (const r of NOISE) rest = rest.replace(r, " ");
	return rest
		.replace(norm(artist), " ")
		.split(/[\s\-–—|/:：「」『』"“”'()（）]+/)
		.some((part) => squash(part) === t);
};

const scoreVideo = (item: SearchItem, artist: string, title: string) => {
	const videoTitle = item.snippet?.title ?? "";
	const channel = item.snippet?.channelTitle ?? "";
	let score = 0;
	const sameArtist = squash(channel).includes(squash(artist)) || squash(artist).includes(squash(channel));
	if (sameArtist) score += 4;
	const topic = /-\s*topic$/i.test(channel);
	const latin = (v: string) => /^[\x20-\x7e]+$/.test(v.trim());
	const otherScript = latin(channel.replace(/\s*-\s*topic$/i, "")) !== latin(artist);
	if ((topic && (sameArtist || otherScript)) || (!topic && /official|公式/i.test(channel))) score += 2;
	if (/official|mv|pv|music video/i.test(videoTitle)) score += 1;
	if (NOT_ORIGINAL.test(videoTitle) && !NOT_ORIGINAL.test(title)) score -= 6;
	if (LIVE.test(videoTitle) && !LIVE.test(title)) score -= 2;
	return score;
};

export const findVideoId = async (apiKey: string, artist: string, title: string): Promise<string | null> => {
	const params = new URLSearchParams({
		part: "snippet",
		type: "video",
		maxResults: "5",
		regionCode: "JP",
		videoEmbeddable: "true",
		videoCategoryId: "10",
		q: `${artist} ${title}`,
		key: apiKey,
	});
	const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
	if (!res.ok) throw new Error(`youtube ${res.status}`);
	const data = (await res.json()) as { items?: SearchItem[] };
	const ranked = (data.items ?? [])
		.filter((item) => titleMatches(item.snippet?.title ?? "", title, artist))
		.map((item, i) => ({ id: item.id?.videoId, score: scoreVideo(item, artist, title) + 2 - i * 0.1 }))
		.filter((r): r is { id: string; score: number } => !!r.id && YOUTUBE_ID.test(r.id))
		.sort((a, b) => b.score - a.score);
	const best = ranked[0];
	return best && best.score >= 3 ? best.id : null;
};

const STREAM = /実況|配信|切り抜き|ゲーム|プレイ|gameplay|stream|vlog|reaction|リアクション|反応|解説/i;

const isoSeconds = (v: string) => {
	const m = v.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
	return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
};

export const fetchVideoSeconds = async (apiKey: string, id: string): Promise<number | null> => {
	const params = new URLSearchParams({ part: "contentDetails", id, key: apiKey });
	const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
	if (!res.ok) return null;
	const data = (await res.json()) as { items?: { contentDetails?: { duration?: string } }[] };
	const raw = data.items?.[0]?.contentDetails?.duration;
	return raw ? isoSeconds(raw) : null;
};

export const checkPastedVideo = (video: VideoInfo, song: { title: string; artistName: string; durationMs: number | null }, seconds: number | null) => {
	if (STREAM.test(video.title) && !STREAM.test(song.title)) {
		return "実況や配信の動画は使えません。曲そのものの動画（公式の MV や音源）のリンクを貼ってください";
	}
	if (!titleMatches(video.title, song.title, song.artistName)) {
		return "この曲の動画ではないようです。曲名が入った動画（公式の MV や音源）のリンクを貼ってください";
	}
	if (seconds && song.durationMs) {
		const songSeconds = song.durationMs / 1000;
		if (seconds < songSeconds * 0.7 || seconds > songSeconds + Math.max(120, songSeconds * 0.5)) {
			const clock = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}`;
			return `動画の長さが曲と合いません（曲 ${clock(songSeconds)}・動画 ${clock(seconds)}）。曲そのものの動画のリンクを貼ってください`;
		}
	}
	return null;
};
