import { Disc3, LayoutGrid, Pointer, Radio, Scissors, Undo2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, type Me, type Shelf, type Song } from "../api";
import { useCached } from "../cache";
import { loadMe } from "../reactions";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";
import LoginButtons from "../ui/LoginButtons";
import SettingsButton from "../ui/SettingsButton";
import { useWide } from "../ui/useWide";
import Crate from "./collection/Crate";
import Deck from "./collection/Deck";
import { fly, useReduced } from "./collection/motion";
import { monthSummary, shelfRecords, toRecords, type Rec, type Tab } from "./collection/records";
import Tracks from "./collection/Tracks";
import Wall, { type Drop } from "./collection/Wall";

// 乗せる動きの間（iOS の試作と同じ）：盤が飛ぶ → 0.45秒でアームが降りる → 0.5秒で収録曲が出る
const ARM_AT = 450;
const ARM_UP = 300;

const Empty = ({ tab }: { tab: Tab }) => (
	<div className="col-empty">
		<div className="col-empty-boxes" aria-hidden="true">
			<span />
			<span />
			<span />
		</div>
		{tab === "reacted" ? (
			<>
				<p className="col-empty-title">まだ棚は空っぽです</p>
				<p className="sub col-empty-text">フィードで札を押すと、その曲のレコードが届きます</p>
				<Link to="/" className="btn yellow col-empty-btn">
					<Radio size={18} aria-hidden="true" />
					フィードへ
				</Link>
			</>
		) : (
			<>
				<p className="col-empty-title">まだ切り抜いた曲はありません</p>
				<p className="sub col-empty-text">切り抜くと、その曲のレコードが棚に並びます</p>
				<Link to="/post" className="btn yellow col-empty-btn">
					<Scissors size={18} aria-hidden="true" />
					切り抜く
				</Link>
			</>
		)}
	</div>
);

const LoginCard = () => (
	<section className="col-login" aria-label="ログイン">
		<div>
			<p className="col-login-title">ログインすると、棚を引き継げます</p>
			<p className="sub small">別の端末でも、同じレコードが並びます</p>
		</div>
		<LoginButtons />
	</section>
);

const CollectionPage = () => {
	const [params, setParams] = useSearchParams();
	const tab: Tab = params.get("tab") === "mine" ? "mine" : "reacted";
	// 見せ方：プレーヤー（ターンテーブルとめくる棚）か、棚（月ごとの棚板に並べる）
	const view = params.get("view") === "shelf" ? "shelf" : "player";
	const wide = useWide();
	const reduced = useReduced();
	const fetched = useCached<Me>("me", loadMe);
	const me = fetched.data ?? null;
	const [now] = useState(() => new Date());

	const recs = useMemo(() => (me ? toRecords(tab === "mine" ? me.mine : me.reacted, tab) : []), [me, tab]);
	const summary = useMemo(() => monthSummary(me?.reacted ?? [], now), [me, now]);

	// 自分の棚（ログインしている人だけ）
	const signedIn = !!me?.user;
	const shelfFetch = useCached<{ shelves: Shelf[] }>(signedIn ? "shelves" : "shelves:none", () =>
		signedIn ? api.shelves() : Promise.resolve({ shelves: [] }),
	);
	const shelves = useMemo(() => (signedIn ? (shelfFetch.data?.shelves ?? []) : null), [signedIn, shelfFetch.data]);
	const [shelfError, setShelfError] = useState<string | null>(null);
	const myShelfRecs = useMemo(() => (me && shelves ? shelfRecords(shelves, me) : []), [me, shelves]);
	const shelfRecs = useMemo(() => {
		const m = new Map<string, Rec[]>();
		for (const r of myShelfRecs) if (r.shelf) m.set(r.shelf.id, [...(m.get(r.shelf.id) ?? []), r]);
		return m;
	}, [myShelfRecs]);
	// プレーヤーの見せ方の棚は、自分の棚（棚の名前の札で区切る）のあとに月の棚
	const crateRecs = useMemo(() => [...myShelfRecs, ...recs], [myShelfRecs, recs]);
	const [focus, setFocus] = useState(0);
	const focused = crateRecs[Math.min(focus, crateRecs.length - 1)] ?? null;

	// プレーヤーに乗っている盤と、その動き
	const [placed, setPlaced] = useState<Rec | null>(null);
	const [armDown, setArmDown] = useState(false);
	const [showTracks, setShowTracks] = useState(false);
	const [hideDisc, setHideDisc] = useState(false);
	const [hiddenKey, setHiddenKey] = useState<string | null>(null);
	const deckDisc = useRef<HTMLSpanElement>(null);
	const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
	const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
	useEffect(() => () => timers.current.forEach(clearTimeout), []);

	// 流れている切り抜き
	const player = useRef<PlayerHandle>(null);
	const [current, setCurrent] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	const track = placed?.tracks[current] ?? null;
	const videoId = track ? (track.youtubeId ?? placed?.song.youtubeId ?? null) : null;

	const setTab = (t: Tab) => {
		const next = new URLSearchParams(params);
		if (t === "mine") next.set("tab", "mine");
		else next.delete("tab");
		setParams(next, { replace: true });
		setFocus(0);
	};

	const put = (rec: Rec, disc: HTMLElement) => {
		timers.current.forEach(clearTimeout);
		timers.current = [];
		const from = { rect: disc.getBoundingClientRect(), node: disc };
		setCurrent(0);
		setPlaying(false);
		setPlaced(rec);
		setHiddenKey(rec.key);
		if (reduced) {
			setArmDown(true);
			setShowTracks(true);
			return;
		}
		setHideDisc(true);
		// 乗せる先（プレーヤーの盤）が描かれてから飛ばす
		requestAnimationFrame(() => {
			const to = deckDisc.current;
			if (!to) return setHideDisc(false);
			fly(from, to).then(() => setHideDisc(false));
		});
		later(() => setArmDown(true), ARM_AT);
		later(() => setShowTracks(true), ARM_AT + 50);
	};

	const back = () => {
		const rec = placed;
		if (!rec) return;
		timers.current.forEach(clearTimeout);
		timers.current = [];
		setArmDown(false);
		setShowTracks(false);
		player.current?.pause();
		const index = crateRecs.findIndex((r) => r.key === rec.key);
		if (index >= 0) setFocus(index);
		const done = () => {
			const src = deckDisc.current?.parentElement?.querySelector<HTMLElement>(".vinyl");
			const from = src ? { rect: src.getBoundingClientRect(), node: src } : null;
			setPlaced(null);
			if (reduced || !from) return setHiddenKey(null);
			// 棚が描かれてから、その1枚のジャケットへ戻す
			requestAnimationFrame(() => {
				const to = document.querySelector(`.sleeve.on .sleeve-disc`);
				if (!to) return setHiddenKey(null);
				fly(from, to, 480).then(() => setHiddenKey(null));
			});
		};
		if (reduced) done();
		else later(done, ARM_UP);
	};

	// 棚の見せ方へ切り替えるときは、乗っている盤をそのまま下ろす
	const setView = (v: "player" | "shelf") => {
		const next = new URLSearchParams(params);
		if (v === "shelf") {
			next.set("view", "shelf");
			timers.current.forEach(clearTimeout);
			timers.current = [];
			setPlaced(null);
			setArmDown(false);
			setShowTracks(false);
			setHiddenKey(null);
		} else next.delete("view");
		setParams(next, { replace: true });
	};

	// 棚で押した盤は、プレーヤーに切り替えてから乗せる
	const pickFromWall = (rec: Rec, disc: HTMLElement) => {
		const index = crateRecs.findIndex((r) => r.key === rec.key);
		if (index >= 0) setFocus(index);
		setView("player");
		put(rec, disc);
	};

	// 次の切り抜きへ。同じ動画なら、その場で区間の頭へ
	const pick = useCallback(
		(i: number) => {
			if (!placed) return;
			const next = placed.tracks[i];
			const sameVideo = (next.youtubeId ?? placed.song.youtubeId) === videoId;
			setCurrent(i);
			if (sameVideo) player.current?.playFrom(next.seconds);
		},
		[placed, videoId],
	);

	const spinning = !!placed && armDown && playing && !reduced;
	const tabs = (
		<div className="seg col-tabs" role="tablist" aria-label="棚の中身">
			<button type="button" role="tab" aria-selected={tab === "reacted"} onClick={() => setTab("reacted")}>
				反応した
			</button>
			<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>
				切り抜いた
			</button>
		</div>
	);
	const caption = focused && (
		<div key={focused.key} className="col-caption" aria-live="polite">
			<div className="col-caption-title ellipsis">{focused.song.title}</div>
			<div className="sub col-caption-sub ellipsis">
				{focused.song.artistName}・反応 <span className="num">{focused.count}</span>
			</div>
			<div className="sub col-caption-hint">
				<Pointer size={15} aria-hidden="true" />
				押してプレーヤーに乗せる
			</div>
		</div>
	);

	const nowPlaying = placed && (
		<div className={`col-now ${showTracks ? "shown" : ""}`}>
			<div className="col-now-head">
				<div style={{ minWidth: 0 }}>
					<h2 className="col-now-title ellipsis">{placed.song.title}</h2>
					<div className="sub col-now-artist ellipsis">{placed.song.artistName}</div>
				</div>
				<button type="button" className="btn white col-back" onClick={back}>
					<Undo2 size={16} aria-hidden="true" />
					棚に戻す
				</button>
			</div>
			{/* YouTube の決まりで、音だけを流すことはできない。埋め込みは 200×200 より大きく見えるところに出す */}
			<div className="col-video">
				{videoId ? (
					<YouTubePlayer
						ref={player}
						videoId={videoId}
						startAt={track?.seconds}
						loop={track ? { start: track.seconds, end: track.endSeconds } : null}
						onTick={(_, p) => setPlaying(p)}
						onMuted={setMuted}
						onUnplayable={() => setPlaying(false)}
						onLoopEnd={() => {
							if (placed.tracks.length > 1) pick((current + 1) % placed.tracks.length);
						}}
					/>
				) : (
					<p className="col-video-none">この曲は、まだ動画が決まっていません</p>
				)}
				{videoId && muted && (
					<button type="button" className="btn white col-unmute" onClick={() => player.current?.unmute()}>
						<VolumeX size={16} aria-hidden="true" />
						音を出す
					</button>
				)}
			</div>
			<Tracks rec={placed} current={current} playing={playing} onPick={pick} />
		</div>
	);

	const crate = crateRecs.length > 0 && (
		<Crate
			recs={crateRecs}
			wide={wide}
			focus={Math.min(focus, crateRecs.length - 1)}
			onFocus={setFocus}
			onPut={put}
			hiddenKey={hiddenKey}
			reduced={reduced}
			keys={!placed}
			dim={!!placed}
		/>
	);
	const empty = me && crateRecs.length === 0;

	// 自分の棚を変える。見た目を先に変え、うまくいかなければ戻して知らせる
	const songById = useMemo(() => {
		const m = new Map<string, Song>();
		for (const x of [...(me?.reacted ?? []), ...(me?.mine ?? [])]) m.set(x.song.id, x.song);
		return m;
	}, [me]);
	const saveShelves = async (next: Shelf[], changed: Shelf[]) => {
		const before = shelfFetch.data;
		shelfFetch.update({ shelves: next });
		setShelfError(null);
		try {
			const saved = await Promise.all(
				changed.map((sh) =>
					api.setShelfSongs(
						sh.id,
						sh.songs.map((x) => x.id),
					),
				),
			);
			const byId = new Map(saved.map((r) => [r.shelf.id, r.shelf]));
			shelfFetch.update({ shelves: next.map((sh) => byId.get(sh.id) ?? sh) });
		} catch (e) {
			if (before) shelfFetch.update(before);
			setShelfError((e as Error).message);
		}
	};
	const drop = (d: Drop) => {
		if (!shelves) return;
		const song = songById.get(d.song);
		if (!song) return;
		const without = (list: Song[]) => list.filter((x) => x.id !== d.song);
		if (d.to === "remove") {
			const from = shelves.find((sh) => sh.id === d.from);
			if (!from) return;
			const next = { ...from, songs: without(from.songs) };
			return saveShelves(
				shelves.map((sh) => (sh.id === from.id ? next : sh)),
				[next],
			);
		}
		const target = shelves.find((sh) => sh.id === d.to);
		// 月の棚へ戻したときは何もしない（月の棚は反応と切り抜きで決まる）
		if (!target) return;
		const list = without(target.songs);
		// 同じ棚の中で後ろへ動かしたときは、抜いた分だけ前へずれる
		const at = d.from === target.id && d.index > d.fromIndex ? d.index - 1 : d.index;
		list.splice(Math.min(Math.max(0, at), list.length), 0, song);
		const nextTarget = { ...target, songs: list };
		const source = d.from && d.from !== target.id ? shelves.find((sh) => sh.id === d.from) : undefined;
		const nextSource = source ? { ...source, songs: without(source.songs) } : undefined;
		return saveShelves(
			shelves.map((sh) => (sh.id === target.id ? nextTarget : nextSource && sh.id === nextSource.id ? nextSource : sh)),
			nextSource ? [nextTarget, nextSource] : [nextTarget],
		);
	};
	const createShelf = async (name: string) => {
		setShelfError(null);
		try {
			const { shelf } = await api.createShelf(name);
			shelfFetch.update({ shelves: [...(shelves ?? []), shelf] });
		} catch (e) {
			setShelfError((e as Error).message);
		}
	};
	const renameShelf = async (id: string, name: string) => {
		setShelfError(null);
		try {
			const { shelf } = await api.renameShelf(id, name);
			shelfFetch.update({ shelves: (shelves ?? []).map((sh) => (sh.id === id ? shelf : sh)) });
		} catch (e) {
			setShelfError((e as Error).message);
		}
	};
	const deleteShelf = async (id: string) => {
		setShelfError(null);
		try {
			await api.deleteShelf(id);
			shelfFetch.update({ shelves: (shelves ?? []).filter((sh) => sh.id !== id) });
		} catch (e) {
			setShelfError((e as Error).message);
		}
	};
	const nothingAtAll = me && me.reacted.length === 0 && me.mine.length === 0;

	return (
		<div className={`col ${placed ? "placed" : ""} ${view}`}>
			<div className="col-head">
				<h1 className="page-title">コレクション</h1>
				<div className="seg col-view" role="group" aria-label="見せ方">
					<button type="button" aria-label="プレーヤー" aria-pressed={view === "player"} onClick={() => setView("player")}>
						<Disc3 size={wide ? 20 : 18} aria-hidden="true" />
					</button>
					<button type="button" aria-label="棚" aria-pressed={view === "shelf"} onClick={() => setView("shelf")}>
						<LayoutGrid size={wide ? 20 : 18} aria-hidden="true" />
					</button>
				</div>
				<span className="sp-only">
					<SettingsButton />
				</span>
			</div>

			{nothingAtAll && !me.user && <LoginCard />}
			{fetched.error && <p className="error">{fetched.error}</p>}
			{!me && !fetched.error && <p className="muted">読み込み中…</p>}

			{me &&
				view === "shelf" &&
				(empty && !signedIn ? (
					<Empty tab={tab} />
				) : (
					<Wall
						key={tab}
						recs={recs}
						wide={wide}
						onPick={pickFromWall}
						shelves={shelves}
						shelfRecs={shelfRecs}
						onDrop={drop}
						onCreate={createShelf}
						onRename={renameShelf}
						onDelete={deleteShelf}
						error={shelfError}
						reduced={reduced}
					/>
				))}

			{me && view === "player" && (
				<>
					<div className="col-top">
						<Deck
							rec={placed}
							discRef={deckDisc}
							armDown={armDown}
							spinning={spinning}
							hideDisc={hideDisc}
							playing={playing}
							onToggle={() => player.current?.toggle()}
							summary={summary}
							big={wide}
						/>
						{wide && (
							<div className="col-side">
								{placed ? (
									nowPlaying
								) : empty ? (
									<>
										{!nothingAtAll && tabs}
										<Empty tab={tab} />
									</>
								) : (
									<>
										{caption}
										{tabs}
									</>
								)}
							</div>
						)}
					</div>

					{wide ? (
						crate
					) : placed ? (
						nowPlaying
					) : (
						<>
							{!nothingAtAll && (
								<div className="col-bar">
									{tabs}
									{recs.length > 0 && <span className="sub small">{recs.length}枚</span>}
								</div>
							)}
							{empty ? <Empty tab={tab} /> : crate}
							{caption}
						</>
					)}
				</>
			)}
		</div>
	);
};

export default CollectionPage;
