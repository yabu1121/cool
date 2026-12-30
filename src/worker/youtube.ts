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

// 1本の動画から探す曲の上限（曲ごとに Apple へ問い合わせるため）
const MAX_TITLES = 8;

const artistFromChannel = (channel: string) =>
	channel
		.replace(/\s*-\s*Topic$/i, "")
		.replace(/\s*(official|公式).*$/i, "")
		.trim();

export const songQueryFromVideo = ({ title, channel }: VideoInfo): string => {
	let t = title;
	for (const re of NOISE) t = t.replace(re, " ");
	t = t
		.replace(/["“”「」『』]/g, " ")
		.replace(/\s*[/／|｜]\s*/g, " ")
		.replace(/\s+-\s+/g, " ");
	const artist = artistFromChannel(channel);
	const cleaned = t.replace(/\s+/g, " ").trim();
	if (artist && !cleaned.toLowerCase().includes(artist.toLowerCase())) return `${artist} ${cleaned}`.trim();
	return cleaned;
};

const squash = (v: string) => v.toLowerCase().replace(/[\s・._-]/g, "");

// 「曲A / 曲B」のように、かっこの中に並んだ曲名を分ける。1曲だけなら空を返す。
// 半角の / は曲名の一部のこともある（Fate/Zero など）ので、横に空白があるときだけ区切りとみなす
export const songTitlesInVideo = ({ title, channel }: VideoInfo): string[] => {
	for (const [, inside = ""] of title.matchAll(/[「『]([^」』]*)[」』]/g)) {
		const titles = inside
			.split(/\s*[／｜]\s*|\s+[/|]\s*|[/|]\s+/)
			.map((t) => t.trim())
			.filter((t) => t && squash(t) !== squash(artistFromChannel(channel)));
		const unique = [...new Map(titles.map((t) => [squash(t), t])).values()];
		if (unique.length > 1) return unique.slice(0, MAX_TITLES);
	}
	return [];
};
const LIVE = /\blive\b|ライブ|tour|ツアー|武道館|budokan|dome|ドーム|arena|アリーナ|festival|フェス|公演|stage|ステージ/i;

type FoundVideo = { youtubeId: string } & VideoDetail;

type SearchItem = { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } };

const unescape = (v: string) =>
	v
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, "&");
const norm = (v: string) => unescape(v).normalize("NFKC").toLowerCase();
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

// 曲が並んだ動画の、曲ごとの検索語。サーバーからは Apple に断られるので、探すのは受け取った側（web・アプリ）がする
export const listedSongs = (video: VideoInfo): { title: string; artist: string; query: string }[] => {
	const artist = artistFromChannel(video.channel);
	return songTitlesInVideo(video).map((title) => ({ title, artist, query: `${artist} ${title}`.trim() }));
};

export type VideoKind = "official" | "live" | "cover" | "other";

export type VideoCandidate = {
	youtubeId: string;
	title: string;
	channel: string;
	seconds: number | null;
	views: number | null;
	kind: VideoKind;
};

const COVER = /cover|カバー|歌ってみた|弾いてみた|叩いてみた|演奏してみた|弾き語り|アレンジ|arrange|remix|リミックス/i;
const EXCLUDE =
	/実況|切り抜き|ゲーム|プレイ|gameplay|stream|vlog|reaction|リアクション|反応|解説|lyrics?|歌詞|karaoke|カラオケ|耐久|instrumental|tab譜|コード譜|chord|tutorial|弾き方|練習|教則|×|mashup|マッシュアップ|シンクロ|mad\b/i;
const STREAM = /実況|切り抜き|ゲーム|プレイ|gameplay|stream|vlog|reaction|リアクション|反応|解説/i;

const officialChannel = (channel: string, artist: string) => {
	const sameArtist = squash(channel).includes(squash(artist)) || squash(artist).includes(squash(channel));
	if (sameArtist) return true;
	if (/-\s*topic$/i.test(channel)) {
		const latin = (v: string) => /^[\x20-\x7e]+$/.test(v.trim());
		return latin(channel.replace(/\s*-\s*topic$/i, "")) !== latin(artist);
	}
	return /official|公式|records|music japan|entertainment/i.test(channel);
};

// アーティスト本人のチャンネルか。officialChannel は「Official」と名乗るだけの人も通すので、歌詞動画を通すかはこちらで見る
const ownChannel = (channel: string, artist: string) => {
	const name = squash(norm(artist));
	const c = squash(norm(channel));
	return name.length > 1 && (c.startsWith(name) || c.endsWith(name)) && !/歌詞|和訳|lyric|fan|ファン|cover|カバー|切り抜き|まとめ/i.test(channel);
};

const LYRIC = /lyrics?|歌詞/gi;

export const usableVideo = (videoTitle: string, channel: string, song: { title: string; artistName: string }) => {
	if (!titleMatches(videoTitle, song.title, song.artistName)) return false;
	// 本人が出した歌詞動画（Lyric Video）は公式の音源なので使う。他人の歌詞動画は除く
	const checked = ownChannel(channel, song.artistName) ? videoTitle.replace(LYRIC, " ") : videoTitle;
	return !EXCLUDE.test(checked) || EXCLUDE.test(song.title);
};

const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const albumKey = (v: string) => squash(norm(v).replace(/\s+-\s+(?:single|ep)$/, ""));

// ジャケットの音源（YouTube が自動で作る「アーティスト名 - Topic」の動画）は、日本語の曲でも題名がローマ字のことがある。
// 題名では比べられないので、アーティスト・長さ（差は1秒まで）・アルバム名が全部合うものを同じ曲とみなす
export const isRomanizedAudio = (
	video: { title: string; channel: string; seconds: number | null; description: string },
	song: { title: string; artistName: string; albumName: string | null; durationMs: number | null },
) => {
	if (!song.albumName || !song.durationMs || video.seconds === null) return false;
	if (!JAPANESE.test(song.title) || JAPANESE.test(video.title)) return false;
	if (!/\s-\sTopic$/i.test(video.channel)) return false;
	if (squash(norm(video.channel.replace(/\s-\sTopic$/i, ""))) !== squash(norm(song.artistName))) return false;
	if (Math.abs(video.seconds - song.durationMs / 1000) > 1) return false;
	// 概要欄は「Provided to YouTube by …」「曲名 · アーティスト」「アルバム名」が1行ずつ空けて並ぶ
	const [provided, , album] = video.description.split("\n").filter((line) => line.trim());
	return /^Provided to YouTube by /i.test(provided ?? "") && !!album && albumKey(album) === albumKey(song.albumName);
};

export const classifyVideo = (videoTitle: string, channel: string, song: { title: string; artistName: string }): VideoKind => {
	if (COVER.test(videoTitle) && !COVER.test(song.title)) return "cover";
	if (LIVE.test(videoTitle) && !LIVE.test(song.title)) return "live";
	return officialChannel(channel, song.artistName) ? "official" : "other";
};

// songCount は動画に入っている曲の数。曲が並んだ動画は、そのぶん上限を延ばす
export const lengthFits = (seconds: number, durationMs: number | null, songCount = 1) => {
	if (!durationMs) return true;
	const songSeconds = durationMs / 1000;
	return seconds >= songSeconds * 0.6 && seconds <= (songSeconds + Math.max(180, songSeconds * 0.8)) * songCount;
};

const isoSeconds = (v: string) => {
	const m = v.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
	return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
};

export type VideoDetail = { title: string; channel: string; seconds: number | null; views: number | null; description: string };

export const fetchVideoDetails = async (apiKey: string, ids: string[]): Promise<Map<string, VideoDetail>> => {
	const out = new Map<string, VideoDetail>();
	if (ids.length === 0) return out;
	const params = new URLSearchParams({ part: "snippet,contentDetails,statistics", id: ids.join(","), key: apiKey });
	const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
	if (!res.ok) throw new Error(`youtube ${res.status}`);
	const data = (await res.json()) as {
		items?: {
			id?: string;
			snippet?: { title?: string; channelTitle?: string; description?: string };
			contentDetails?: { duration?: string };
			statistics?: { viewCount?: string };
		}[];
	};
	for (const item of data.items ?? []) {
		if (!item.id) continue;
		const raw = item.contentDetails?.duration;
		const views = Number(item.statistics?.viewCount);
		out.set(item.id, {
			seconds: raw ? isoSeconds(raw) : null,
			views: Number.isFinite(views) ? views : null,
			description: item.snippet?.description ?? "",
			title: item.snippet?.title ?? "",
			channel: item.snippet?.channelTitle ?? "",
		});
	}
	return out;
};

export const searchVideos = async (
	apiKey: string,
	song: { title: string; artistName: string; albumName: string | null; durationMs: number | null },
): Promise<VideoCandidate[]> => {
	const params = new URLSearchParams({
		part: "snippet",
		type: "video",
		maxResults: "20",
		regionCode: "JP",
		videoEmbeddable: "true",
		q: `${song.artistName} ${song.title}`,
		key: apiKey,
	});
	const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
	if (!res.ok) throw new Error(`youtube ${res.status}`);
	const data = (await res.json()) as { items?: SearchItem[] };
	const found = (data.items ?? [])
		.map((item) => ({ youtubeId: item.id?.videoId ?? "", title: unescape(item.snippet?.title ?? ""), channel: unescape(item.snippet?.channelTitle ?? "") }))
		.filter((v) => YOUTUBE_ID.test(v.youtubeId));
	const details = await fetchVideoDetails(
		apiKey,
		found.map((v) => v.youtubeId),
	);
	return pickVideos(
		found.flatMap((v) => {
			const detail = details.get(v.youtubeId);
			return detail ? [{ ...detail, ...v }] : [];
		}),
		song,
	);
};

// 見つかった動画から、この曲に使えるものを選ぶ
export const pickVideos = (
	found: FoundVideo[],
	song: { title: string; artistName: string; albumName: string | null; durationMs: number | null },
): VideoCandidate[] => {
	const audio = found.filter((v) => isRomanizedAudio(v, song));
	// 同じアルバムに同じ長さの曲があると見分けられないので、1本に決まるときだけ使う
	const romanized = audio.length === 1 ? audio[0] : null;
	return found.flatMap(({ youtubeId, title, channel, seconds, views }) => {
		// 題名は曲名に直して残す（一覧で読めるように。あとで題名を見て絞るときにも外れない）
		if (youtubeId === romanized?.youtubeId) return [{ youtubeId, title: song.title, channel, seconds, views, kind: "official" as const }];
		if (!usableVideo(title, channel, song) || (seconds !== null && !lengthFits(seconds, song.durationMs))) return [];
		return [{ youtubeId, title, channel, seconds, views, kind: classifyVideo(title, channel, song) }];
	});
};

export const checkPastedVideo = (video: VideoInfo, song: { title: string; artistName: string; durationMs: number | null }, seconds: number | null) => {
	if (STREAM.test(video.title) && !STREAM.test(song.title)) {
		return "実況や切り抜きの動画は使えません。曲そのものの動画（公式の MV や音源、ライブ映像やカバー）のリンクを貼ってください";
	}
	if (!titleMatches(video.title, song.title, song.artistName)) {
		return "この曲の動画ではないようです。曲名が入った動画のリンクを貼ってください";
	}
	const titles = songTitlesInVideo(video);
	const listed = titles.some((t) => squash(baseTitle(t)) === squash(baseTitle(song.title)));
	if (seconds && !lengthFits(seconds, song.durationMs, listed ? titles.length : 1)) {
		const clock = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}`;
		return `動画の長さが曲と合いません（曲 ${clock((song.durationMs ?? 0) / 1000)}・動画 ${clock(seconds)}）。曲そのものの動画のリンクを貼ってください`;
	}
	return null;
};
