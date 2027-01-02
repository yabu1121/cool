import type { Page } from "@playwright/test";

// コレクションの見本のデータ。/api/me を差し替えて、月ごとの棚と収録曲を作る
type Seed = [id: string, title: string, artist: string, ms: number, art: string | null];

const SONGS: Seed[] = [
	["1704093812", "唱", "Ado", 189773, "Music126/v4/80/e8/82/80e8826c-f877-9a74-0e7b-a142108feda0/23UMGIM92958.rgb.jpg"],
	["1739088799", "ライラック", "Mrs. GREEN APPLE", 288200, "Music211/v4/4c/3b/b2/4c3bb247-3be8-0c57-aa9a-7f1775a7b7a8/24UMGIM32931.rgb.jpg"],
	["1490256995", "夜に駆ける", "YOASOBI", 261013, "Music115/v4/fe/58/79/fe58795c-1628-230a-9ffe-300c04b6627c/194491717186.jpg"],
	["1706832137", "怪獣の花唄", "Vaundy", 224805, "Music116/v4/09/89/00/09890002-b2de-3637-39b2-f6c2d34d0e93/197189854859.jpg"],
	["1536027148", "白日", "King Gnu", 274913, "Music114/v4/3e/b8/ef/3eb8ef78-c575-eb81-f982-aaec74b5fe53/jacket_BVXX01177B00Z_550.jpg"],
	["1551508124", "ギラギラ", "Ado", 276213, "Music124/v4/2b/fc/69/2bfc69c8-1c1b-2b1c-6a52-2d5d610a9ce8/21UMGIM02074.rgb.jpg"],
	["1860538548", "AIZO", "King Gnu", 215858, "Music211/v4/9f/8a/0b/9f8a0bc1-e6ee-5873-4fc9-9a75b0d58e2a/4547366794816.jpg"],
	["1706829387", "しわあわせ", "Vaundy", 278250, "Music126/v4/26/7f/ca/267fca78-32f8-1504-95fe-d74245126abe/197189907456.jpg"],
];

const KINDS = ["lyrics", "vocal", "intro", "vocal", "guitar", "riff"];
const RX = ["shimiru", "cool", "agaru", "toriha"];

// 何日前かで決めると、月初めに「今月の5曲」が先月へこぼれて棚が分かれる。いつ動かしても、今月と先月にちょうど分かれる日時にする。
// n は新しい順の番号（今月は 0〜9、先月は 0〜14）。月の境目は、画面と同じ日本時間で決める（CI の時計は日本時間ではない）
const JST = 9 * 3_600_000;
const monthStart = (back: number) => {
	const now = new Date(Date.now() + JST);
	return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1) - JST;
};
const thisMonth = (n: number) => {
	const start = monthStart(0);
	return new Date(start + (Date.now() - start) * (1 - n / 10)).toISOString();
};
const lastMonth = (n: number) => new Date(monthStart(1) + (15 - n) * 86_400_000).toISOString();

export const buildMe = ({ art = false, user = false, empty = false } = {}) => {
	const song = ([id, title, artistName, durationMs, path]: Seed) => ({
		id,
		title,
		artistName,
		albumName: title,
		artworkUrl: art && path ? `https://is1-ssl.mzstatic.com/image/thumb/${path}/300x300bb.jpg` : null,
		durationMs,
		youtubeId: `vid${id.slice(-6)}`,
		storeUrl: null,
	});
	let id = 9000;
	const moment = (s: Seed, i: number, at: string, likes: number) => ({
		id: ++id,
		songId: s[0],
		seconds: 30 + i * 47,
		endSeconds: 30 + i * 47 + 20 + (i % 3) * 10,
		youtubeId: `vid${s[0].slice(-6)}`,
		kind: KINDS[i % KINDS.length],
		body: "",
		likes,
		authorKey: null,
		createdAt: at,
		song: song(s),
		reactions: { cool: likes, shimiru: 0, agaru: 0, toriha: 0 },
	});
	// 今月に5曲（1曲目は4切り抜き）、先月に3曲
	const reacted = empty
		? []
		: [
				...[0, 1, 2, 3].map((i) => ({ ...moment(SONGS[0], i, thisMonth(0), 12 - i * 3), kinds: [RX[i]], at: thisMonth(0) })),
				...SONGS.slice(1, 5).map((s, j) => ({ ...moment(s, j + 1, thisMonth(j + 1), 5), kinds: [RX[j % 4]], at: thisMonth(j + 1) })),
				...SONGS.slice(5, 8).map((s, j) => ({ ...moment(s, j, lastMonth(j), 3), kinds: [RX[(j + 1) % 4]], at: lastMonth(j) })),
			];
	const mine = empty ? [] : [SONGS[2], SONGS[4], SONGS[6]].map((s, j) => moment(s, j, thisMonth(j), 6 - j));
	return {
		user: user ? { name: "テスト", email: "test@example.com", image: null } : null,
		deletion: null,
		reacted,
		mine,
	};
};

export const mockMe = (page: Page, opts?: Parameters<typeof buildMe>[0]) => page.route("**/api/me?**", (r) => r.fulfill({ json: buildMe(opts) }));

type MockShelf = { id: string; name: string; songs: ReturnType<typeof buildMe>["reacted"][number]["song"][] };

// 自分の棚の API の偽物。頼まれた中身をそのまま覚えて返す。PUT で送られた並びは puts に残す
export const mockShelves = async (page: Page, initial: { name: string; songIds: string[] }[] = []) => {
	const songs = new Map(buildMe().reacted.map((m) => [m.song.id, m.song]));
	let n = 0;
	const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
	const shelves: MockShelf[] = initial.map((s) => ({ id: id(), name: s.name, songs: s.songIds.map((x) => songs.get(x)!) }));
	const puts: { id: string; songIds: string[] }[] = [];
	await page.route("**/api/shelves**", async (r) => {
		const req = r.request();
		const url = new URL(req.url());
		const m = url.pathname.match(/^\/api\/shelves(?:\/([^/]+))?(\/songs)?$/);
		const sid = m?.[1];
		const body = req.postData() ? (JSON.parse(req.postData()!) as { name?: string; songIds?: string[] }) : {};
		if (req.method() === "GET") return r.fulfill({ json: { shelves } });
		if (req.method() === "POST") {
			const shelf = { id: id(), name: body.name!.trim(), songs: [] };
			shelves.push(shelf);
			return r.fulfill({ json: { shelf } });
		}
		const shelf = shelves.find((s) => s.id === sid);
		if (!shelf) return r.fulfill({ status: 404, json: { error: "見つかりません" } });
		if (req.method() === "PATCH") {
			shelf.name = body.name!.trim();
			return r.fulfill({ json: { shelf } });
		}
		if (req.method() === "DELETE") {
			shelves.splice(shelves.indexOf(shelf), 1);
			return r.fulfill({ json: { ok: true } });
		}
		puts.push({ id: shelf.id, songIds: body.songIds! });
		shelf.songs = body.songIds!.map((x) => songs.get(x)!);
		return r.fulfill({ json: { shelf } });
	});
	return { shelves, puts };
};
