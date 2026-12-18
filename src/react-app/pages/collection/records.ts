import type { Me, MeMoment, Reaction, Shelf, Song } from "../../api";

export type Tab = "reacted" | "mine";

// 棚の1枚（レコード）＝ある月の、ある曲。収録曲はその月にその曲で反応した（切り抜いた）切り抜き
export type Rec = {
	key: string;
	month: string;
	monthLabel: string;
	song: Song;
	tracks: MeMoment[];
	/** 盤の黄色い弧（いちばん反応した区間） */
	top: MeMoment;
	/** 下の行に出す「反応 N」。反応した＝反応した切り抜きの数、切り抜いた＝自分の切り抜きに来た反応の数 */
	count: number;
	mine: boolean;
	/** 自分の棚に置いた盤のとき、その棚。month と monthLabel には棚の id と名前が入る（区切りの札に使う） */
	shelf?: { id: string; name: string };
};

const when = (m: MeMoment) => m.at ?? m.createdAt;

const monthOf = (iso: string) => {
	const d = new Date(iso);
	return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: `${d.getMonth() + 1}` };
};

const likesOf = (m: MeMoment) => m.likes ?? 0;

// 新しい月から。月の中は、最後に触った曲から
export const toRecords = (list: MeMoment[], tab: Tab): Rec[] => {
	const map = new Map<string, Rec>();
	for (const m of list) {
		const mo = monthOf(when(m));
		const key = `${mo.key}:${m.song.id}`;
		const r = map.get(key) ?? { key, month: mo.key, monthLabel: mo.label, song: m.song, tracks: [], top: m, count: 0, mine: tab === "mine" };
		r.tracks.push(m);
		map.set(key, r);
	}
	const recs = [...map.values()];
	for (const r of recs) {
		// A1 がいちばん反応の多い切り抜き（盤の黄色い弧と同じ）
		r.tracks.sort((a, b) => likesOf(b) - likesOf(a) || a.seconds - b.seconds);
		r.top = r.tracks[0];
		r.count = tab === "mine" ? r.tracks.reduce((n, m) => n + likesOf(m), 0) : r.tracks.length;
	}
	const latest = (r: Rec) => Math.max(...r.tracks.map((m) => new Date(when(m)).getTime()));
	return recs.sort((a, b) => (a.month === b.month ? latest(b) - latest(a) : a.month < b.month ? 1 : -1));
};

// 収録曲の番号。前半を A 面、後半を B 面に（4曲なら A1 A2 B1 B2）
export const sideOf = (i: number, n: number) => {
	const a = Math.ceil(n / 2);
	return i < a ? `A${i + 1}` : `B${i - a + 1}`;
};

// プレーヤーの右下：今月の「反応した」の数と、押したリアクションの内訳
export const monthSummary = (reacted: MeMoment[], now: Date) => {
	const key = monthOf(now.toISOString()).key;
	const these = reacted.filter((m) => monthOf(when(m)).key === key);
	const rx: Record<Reaction, number> = { cool: 0, shimiru: 0, agaru: 0, toriha: 0 };
	for (const m of these) for (const k of m.kinds ?? []) rx[k] += 1;
	return { month: now.getMonth() + 1, total: these.length, rx };
};

// ジャケットは大きく出すので、600px の絵を頼む（Apple の絵の URL は大きさを名前に持つ）
export const bigArt = (url: string | null | undefined) => url?.replace("300x300bb", "600x600bb") ?? null;

// 自分の棚に置いた曲の盤。収録曲は、その曲で反応した・切り抜いた切り抜きを全部（月は問わない）。
// 切り抜きがもう残っていない曲（消した・見えなくなった）は出さない
export const shelfRecords = (shelves: Shelf[], me: Me): Rec[] => {
	const bySong = new Map<string, MeMoment[]>();
	const seen = new Set<number>();
	for (const m of [...me.reacted, ...me.mine]) {
		if (seen.has(m.id)) continue;
		seen.add(m.id);
		bySong.set(m.song.id, [...(bySong.get(m.song.id) ?? []), m]);
	}
	const mine = new Set(me.mine.map((m) => m.song.id));
	return shelves.flatMap((sh) =>
		sh.songs.flatMap((song): Rec[] => {
			const tracks = [...(bySong.get(song.id) ?? [])].sort((a, b) => likesOf(b) - likesOf(a) || a.seconds - b.seconds);
			if (tracks.length === 0) return [];
			return [
				{
					key: `shelf:${sh.id}:${song.id}`,
					month: `shelf:${sh.id}`,
					monthLabel: sh.name,
					song: tracks[0].song,
					tracks,
					top: tracks[0],
					count: tracks.length,
					mine: mine.has(song.id),
					shelf: { id: sh.id, name: sh.name },
				},
			];
		}),
	);
};
