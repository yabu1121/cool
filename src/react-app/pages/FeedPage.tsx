import { ChevronRight, Crown, Ellipsis, Scissors, Send } from "lucide-react";
import {
	type ComponentProps,
	type MouseEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, clock, cutPath, kindOf, momentPath, songLength, type FeedList, type FeedMoment, type Moment } from "../api";
import { fetchCached, keep as keepCached, peek, rememberSongs, useCached } from "../cache";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";
import Dial from "../ui/Dial";
import { Chevron, Play } from "../ui/Icons";
import { CutStep, ListenStep, ReactStep, SoundStep, SwipeStep, type TourStep } from "../ui/FeedTour";
import { cutGuideSeen, feedTour, guideSeen, markGuideSeen, type TourLeg } from "../ui/guideStore";
import PullToRefresh from "../ui/PullToRefresh";
import MomentActions from "../ui/MomentActions";
import SettingsButton from "../ui/SettingsButton";
import Logo from "../ui/Logo";
import RangeProgress from "../ui/RangeProgress";
import ReactionBar from "../ui/ReactionBar";
import ReplyCard from "../ui/ReplyCard";
import Note from "../ui/Note";
import SendSheet from "../ui/SendSheet";
import { autoNext, blockedAuthors, repeatCount, visibleTo, volume } from "../ui/store";
import VolumeControl from "../ui/VolumeControl";
import EmptyArt from "../ui/EmptyArt";
import { rememberHeard } from "../heard";
import { track } from "../track";
import { useSmoothTime } from "../ui/useSmoothTime";
import { useWide } from "../ui/useWide";
import { useReduced } from "./collection/motion";

type Tab = "new" | "top";

// 届いた切り抜き（/c/:id から来たとき）。フィードの先頭に置き、同じ曲のほかの切り抜きも出す
type Arrived = { id: string; m: FeedMoment | null; others: Moment[] };

const keyOf = (tab: Tab) => (tab === "new" ? "feed:new" : "rank:moments:week:all");

// 残りがこの枚数になったら、新着の続きを読む（PC の「このあと」が途切れない数）
const MORE_AHEAD = 10;
// 続きを続けてこの回数読めなかったら、手元の分だけで先頭へ続ける
const MORE_TRIES = 3;
const MORE_RETRY_MS = 2000;

// 読み直すのは新しい30件だけなので、前に読んだ続きを後ろに付け直す。つながらないほど新しい投稿が増えていたら、新しい方だけにする
const withTail = (fresh: FeedList, old: FeedList | undefined): FeedList => {
	const lastId = fresh.moments[fresh.moments.length - 1]?.id;
	const at = old?.moments.findIndex((m) => m.id === lastId) ?? -1;
	if (!old || at < 0 || at === old.moments.length - 1) return fresh;
	return { moments: appended(fresh.moments, old.moments.slice(at + 1)), next: old.next };
};

const appended = (list: FeedMoment[], more: FeedMoment[]) => {
	const ids = new Set(list.map((m) => m.id));
	return [...list, ...more.filter((m) => !ids.has(m.id))];
};

const loadFeed = (tab: Tab) => async (): Promise<FeedList> => {
	const r = tab === "new" ? withTail(await api.feed(), peek<FeedList>(keyOf(tab))) : await api.rankMoments("week", "all");
	rememberSongs(r.moments.map((m) => m.song));
	return r;
};

// フィードで最後に見ていた1枚。ほかのページから戻ったとき、ここから続ける（タブを閉じるまで）
let lastSpot: { tab: Tab; id: number; round: number } | null = null;

const spotIndex = (list: { id: number }[], spot: { id: number; round: number }) => {
	const i = list.findIndex((m) => m.id === spot.id);
	return i < 0 ? 0 : spot.round * list.length + i;
};

// 読み直した一覧で、並びはそのまま中身（リアクションの数など）だけ新しくする。消えた切り抜きは残す
const refreshed = (old: FeedMoment[], fresh: FeedMoment[]) => {
	const byId = new Map(fresh.map((m) => [m.id, m]));
	return old.map((m) => byId.get(m.id) ?? m);
};
// この時間とどまった曲だけを「さっき聴いた曲」に残す（めくって通り過ぎた曲は残さない）
const HEARD_AFTER = 2000;
// 初めての人に、この枚数目で「いいと思ったら押す」を出す
const TOUR_REACT_AT = 2;
// 自分でめくらず流したままの人には、めくり方をもう1曲ぶん出しておく
const TOUR_REACT_IDLE = 3;
// リアクションを押してから、✂の案内に替えるまで（数が増えるのを見せる）
const TOUR_CUT_MS = 1200;
// これだけ見えていた案内を「見せた」と数える。勢いよくめくって一瞬だけ通った1枚で、案内を終わらせないため
const TOUR_SHOWN_MS = 800;
const OTHERS_MAX = 3;
// PC の「このあと」に並べる数
const UPCOMING = 8;

const videoOf = (m: FeedMoment) => m.youtubeId ?? m.song.youtubeId ?? null;

// 今の再生位置と、流れているか。プレーヤーから 0.2 秒ごとに届くので、ページ全体ではなく進みの行だけを描き直す。
// jumps は押したりなぞったりして動かした回数（進みの行をなめらかにせず、すぐその位置へ合わせるため）
const playhead = (() => {
	let t = 0;
	let playing = false;
	let jumps = 0;
	const listeners = new Set<() => void>();
	const emit = () => {
		for (const l of listeners) l();
	};
	return {
		get: () => t,
		playing: () => playing,
		jumps: () => jumps,
		set: (v: number, p = playing) => {
			t = v;
			playing = p;
			emit();
		},
		seek: (v: number) => {
			t = v;
			jumps += 1;
			emit();
		},
		subscribe: (l: () => void) => {
			listeners.add(l);
			return () => {
				listeners.delete(l);
			};
		},
	};
})();

// 進みの行：切り抜きの区間の中での進み。左に始まり、右に終わり。押す・なぞると区間の中の位置へ動かす
const Progress = ({ m, live, rank, onSeek }: { m: FeedMoment; live: boolean; rank: number | null; onSeek: (t: number) => void }) => {
	const raw = useSyncExternalStore(playhead.subscribe, playhead.get);
	const playing = useSyncExternalStore(playhead.subscribe, playhead.playing);
	const jumps = useSyncExternalStore(playhead.subscribe, playhead.jumps);
	// 位置は間をあけて届くので、流れている間はつまみを毎フレームなめらかに動かす（止めたとき・動かしたときはすぐその位置へ）
	const t = useSmoothTime(raw, live && playing, jumps);
	return (
		<RangeProgress start={m.seconds} end={m.endSeconds} now={live ? t : m.seconds} live={live} onSeek={onSeek}>
			{rank !== null && (
				<span className="fd-rank">
					<Crown size={13} aria-hidden="true" />
					今週 <span className="num">{rank}</span>位
				</span>
			)}
		</RangeProgress>
	);
};

const noTime = () => -1;
const notPlaying = () => false;

// 切り抜きのレコード。動画を流している1枚（live）だけ、再生位置に合わせて動かし、止めたら一緒に止める
const ClipDial = ({ live, start, end, ...rest }: Omit<ComponentProps<typeof Dial>, "now" | "playing"> & { live: boolean; start: number; end: number }) => {
	const raw = useSyncExternalStore(playhead.subscribe, live ? playhead.get : noTime);
	const playing = useSyncExternalStore(playhead.subscribe, live ? playhead.playing : notPlaying);
	// 次の動画が読み込まれるまでは前の動画の位置が残っているので、区間の外なら頭に置く
	const now = live && (raw < start || raw > end) ? start : raw;
	return <Dial {...rest} start={start} end={end} now={now} playing={playing} />;
};

// 切り抜きごとの動画の枠。今の1枚は空けておき、上に重ねたプレーヤー（Stage）が入る
const SlideVideo = ({ m, active }: { m: FeedMoment; active: boolean }) => {
	if (!videoOf(m)) {
		return (
			<div className="video">
				<div className="video-empty">この曲の動画はまだありません</div>
			</div>
		);
	}
	if (active) return <div className="video" />;
	return (
		<div className="video">
			<div className="poster" aria-hidden="true">
				{m.song.artworkUrl && <img src={m.song.artworkUrl} alt="" loading="lazy" />}
				<span>
					<Play /> {clock(m.seconds)} から
				</span>
			</div>
		</div>
	);
};

type StageProps = {
	m: FeedMoment;
	stage: RefObject<HTMLDivElement | null>;
	player: RefObject<PlayerHandle | null>;
	muted: boolean;
	waiting: boolean;
	waitForTap: boolean;
	onWaiting: (waiting: boolean) => void;
	onListen: () => void;
	onTick: (seconds: number, playing: boolean) => void;
	onMuted: (muted: boolean) => void;
	onEnd: () => void;
	onUnplayable: () => void;
	onApiError: () => void;
};

// フィードのプレーヤーは1つだけ。切り抜きが変わっても作り直さず、次の動画を読み込む。
// 作り直すと iPhone では切り抜きごとにタップが要り、裏のタブでは古いプレーヤーの音が残ることがあるため
const Stage = ({ m, stage, player, muted, waiting, waitForTap, onWaiting, onListen, onTick, onMuted, onEnd, onUnplayable, onApiError }: StageProps) => {
	const range = useMemo(() => ({ start: m.seconds, end: m.endSeconds }), [m.seconds, m.endSeconds]);
	const level = volume.use();
	// 埋め込みの上には何も重ねない。音なしのときは、操作の行の音量ボタンを黒くして知らせる
	return (
		<div ref={stage} className="video tappable feed-stage" onClick={() => (waiting ? onListen() : muted ? player.current?.unmute() : player.current?.toggle())}>
			<YouTubePlayer
				ref={player}
				videoId={videoOf(m)!}
				startAt={m.seconds}
				loop={range}
				onTick={onTick}
				onMuted={onMuted}
				onUnplayable={onUnplayable}
				onApiError={onApiError}
				onLoopEnd={onEnd}
				volume={level}
				waitForTap={waitForTap}
				onWaiting={onWaiting}
			/>
		</div>
	);
};

// PC の「このあと」。パネルに収まるぶんだけ並べる（はみ出した行が前後のボタンに重ならないように）
const ROW = 70;
const Upcoming = ({ items, onGo }: { items: { at: number; m: FeedMoment }[]; onGo: (i: number) => void }) => {
	const box = useRef<HTMLUListElement>(null);
	const [fit, setFit] = useState(UPCOMING);
	useLayoutEffect(() => {
		const el = box.current;
		if (!el) return;
		const measure = () => setFit(Math.max(1, Math.floor(el.clientHeight / ROW)));
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return (
		<ul className="fd-next" ref={box}>
			{items.slice(0, fit).map(({ at, m: u }) => (
				<li key={`${at}-${u.id}`}>
					<button type="button" onClick={() => onGo(at)}>
						<Dial size={46} len={songLength(u.song)} start={u.seconds} end={u.endSeconds} art={u.song.artworkUrl} playing={false} />
						<span className="fd-next-main">
							<span className="fd-next-line">
								<span className="fd-next-title ellipsis">{u.song.title}</span>
								<span className="sub small ellipsis">{u.song.artistName}</span>
							</span>
							<span className="fd-next-line">
								<span className="num">
									{clock(u.seconds)} – {clock(u.endSeconds)}
								</span>
								<span className="fd-chip">{kindOf(u.kind).label}</span>
							</span>
						</span>
					</button>
				</li>
			))}
		</ul>
	);
};

const FeedPage = () => {
	const { id: arrivedId } = useParams();
	const navigate = useNavigate();
	const [arrivedState, setArrived] = useState<Arrived | null>(null);
	const arrived = arrivedId && arrivedState?.id === arrivedId ? arrivedState : null;
	// 戻ってきたときは、前に見ていたタブと1枚から（届いた切り抜きから来たときは先頭から）
	const [spot] = useState(() => {
		if (arrivedId || !lastSpot) return null;
		const cached = peek<FeedList>(keyOf(lastSpot.tab));
		if (!cached) return null;
		// 続きが残っているうちは1周ぶんしか並べないので、1周目の同じ1枚へ戻す
		const at = cached.next ? { ...lastSpot, round: 0 } : lastSpot;
		return { tab: lastSpot.tab, active: spotIndex(visibleTo(cached.moments, blockedAuthors.get()), at) };
	});
	const [tab, setTab] = useState<Tab>(spot?.tab ?? "new");
	const feedKey = keyOf(tab);
	const fetched = useCached<FeedList>(feedKey, loadFeed(tab));
	const [active, setActive] = useState(spot?.active ?? 0);
	const blocked = blockedAuthors.use();
	const slides = useRef<(HTMLElement | null)[]>([]);
	const box = useRef<HTMLDivElement>(null);
	const feedScroller = useCallback(() => box.current, []);
	const player = useRef<PlayerHandle>(null);
	const stage = useRef<HTMLDivElement>(null);
	const [videoMuted, setVideoMuted] = useState(false);
	// 動画を流さずに、「ここから聴く」が押されるのを待っているか
	const [onHold, setOnHold] = useState(() => !guideSeen() && !feedTour.heard);
	const wide = useWide();
	const reduced = useReduced();
	// 「その他」を開いている切り抜き（スライドの番号）
	const [menuAt, setMenuAt] = useState<number | null>(null);
	// 初めての人への案内の途中か
	const [touring, setTouring] = useState(() => !guideSeen());
	const [heard, setHeard] = useState(feedTour.heard);
	const [moved, setMoved] = useState(feedTour.moved);
	const [clipsSeen, setClipsSeen] = useState(feedTour.clips.size);
	const [tourLeg, setTourLeg] = useState<TourLeg>(() => (feedTour.leg === "learn" ? "learn" : "cut"));
	// 「友だちに送る」を開いている切り抜き（スライドの番号）
	const [sendAt, setSendAt] = useState<number | null>(null);
	// 聴き終わって「お返しに1曲送る」を出している、届いた切り抜き
	const [replyTo, setReplyTo] = useState<number | null>(null);
	const [reacting, setReacting] = useState<number | null>(null);
	// 流せなかった切り抜きと、YouTube の部品を読み込めなかったか
	const [dead, setDead] = useState<number | null>(null);
	const [noPlayer, setNoPlayer] = useState(false);

	// 出す一覧。見ている途中に読み直した一覧が届いても並びは変えない（今の1枚が別の切り抜きに入れ替わらないように）。先頭にいるときはそのまま差し替える
	// next は、並べた最後の1枚より古い切り抜きを読む位置（もうなければ null）
	const [held, setHeld] = useState<{ key: string; from: FeedMoment[]; list: FeedMoment[]; next: string | null } | null>(null);
	const fresh = fetched.data?.moments;
	if (fresh && (held?.key !== feedKey || held.from !== fresh)) {
		const keep = held?.key === feedKey && active > 0;
		setHeld({
			key: feedKey,
			from: fresh,
			list: keep ? refreshed(held.list, fresh) : fresh,
			next: keep ? held.next : (fetched.data?.next ?? null),
		});
	}

	useEffect(() => {
		if (!arrivedId) return;
		let on = true;
		api
			.moment(arrivedId)
			.then(async (r) => {
				if (!on) return;
				setArrived({ id: arrivedId, m: { ...r.moment, song: r.song }, others: [] });
				track("share_open", { momentId: r.moment.id, songId: r.song.id });
				const detail = await fetchCached(`song:${r.song.id}`, () => api.song(r.song.id, r.song)).catch(() => null);
				if (!on || !detail || "redirect" in detail) return;
				const others = detail.moments
					.filter((x) => x.id !== r.moment.id)
					.sort((a, b) => a.seconds - b.seconds)
					.slice(0, OTHERS_MAX);
				setArrived((a) => (a?.id === arrivedId ? { ...a, others } : a));
			})
			// 消された切り抜きなどで読めないときは、いつものフィードを出す
			.catch(() => on && setArrived({ id: arrivedId, m: null, others: [] }));
		return () => {
			on = false;
		};
	}, [arrivedId]);

	// 届いた切り抜きは「新着」の先頭に置く。読み込むまではフィードを出さない（先頭が入れ替わらないように）
	const waiting = !!arrivedId && !arrived;
	const list = useMemo(() => {
		const got = held?.key === feedKey ? held.list : null;
		if (waiting || !got) return null;
		const base = arrived?.m && tab === "new" ? [arrived.m, ...got.filter((x) => x.id !== arrived.m!.id)] : got;
		return visibleTo(base, blocked);
	}, [held, feedKey, tab, blocked, arrived, waiting]);
	const arrivedMomentId = tab === "new" ? arrived?.m?.id : undefined;
	// 新着の続きを、最後に近づいたら裏で読んで後ろに足す。全部読むまでは先頭へ続けない（途中に足すと、2周目の並びがずれるため）
	const [tries, setTries] = useState(0);
	const cursor = held?.key === feedKey ? held.next : null;
	const more = !!cursor && tries < MORE_TRIES;
	const near = !!list && list.length - active <= MORE_AHEAD;
	useEffect(() => {
		if (!more || !near || !cursor) return;
		let on = true;
		const timer = setTimeout(() => {
			api.feed(cursor).then(
				(r) => {
					if (!on) return;
					rememberSongs(r.moments.map((m) => m.song));
					setTries(0);
					setHeld((h) => (h?.key === feedKey && h.next === cursor ? { ...h, list: appended(h.list, r.moments), next: r.next ?? null } : h));
				},
				() => on && setTries((n) => n + 1),
			);
		}, tries * MORE_RETRY_MS);
		return () => {
			on = false;
			clearTimeout(timer);
		};
	}, [more, near, cursor, tries, feedKey]);
	// ほかのページから戻ったときに同じ1枚から続けられるよう、足した分も置いておく
	useEffect(() => {
		if (held && held.list.length > held.from.length) keepCached(held.key, { moments: held.list, next: held.next });
	}, [held]);
	const looped = more || (list?.length ?? 0) > 1;
	// 最後に近づいたら、同じ並びをもう一周ぶん後ろに足す（最初へ巻き戻さず、下へ流れ続ける）
	// 「このあと」から先の1枚を選んだときは、そこまで足してから進む（reach）
	const [reach, setReach] = useState(0);
	const rounds = list && looped && !more ? Math.floor((Math.max(active, reach) + 2) / list.length) + 1 : 1;
	const shown = useMemo(() => {
		if (!list) return null;
		if (!looped) return list.map((m) => ({ m, round: 0 }));
		return Array.from({ length: rounds }, (_, round) => list.map((m) => ({ m, round }))).flat();
	}, [list, looped, rounds]);

	// 見張りは1つを使い続け、足したカードだけを加える。作り直すと、その瞬間にめくった動きを見落として、動画が前の1枚のままになる
	const watcher = useRef<IntersectionObserver | null>(null);
	const watched = useRef(new WeakSet<Element>());
	useEffect(() => {
		const root = box.current;
		if (!root) return;
		// カードごとの最初の通知は、付けたときの位置を知らせるだけなので使わない。
		// 使うと、並びを替えたとき（スクロールが動かない裏のタブなど）に、前の1枚へ戻ってしまう
		const told = new WeakSet<Element>();
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!told.has(e.target)) told.add(e.target);
					else if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
				}
			},
			{ root, threshold: 0.6 },
		);
		watcher.current = io;
		return () => {
			io.disconnect();
			watcher.current = null;
			watched.current = new WeakSet();
		};
	}, []);
	useEffect(() => {
		for (const el of slides.current) {
			if (!el || watched.current.has(el)) continue;
			watched.current.add(el);
			watcher.current?.observe(el);
		}
	}, [shown]);

	// 戻ってきたときは、前に見ていた1枚の位置までスクロールしておく（最初に並べたときに1回だけ）
	const restored = useRef(false);
	useLayoutEffect(() => {
		if (restored.current || !shown) return;
		restored.current = true;
		const el = slides.current[active];
		if (active > 0 && el && box.current) box.current.scrollTop = el.offsetTop;
		// oxlint-disable-next-line react/exhaustive-deps -- 最初に並んだときだけ
	}, [shown]);

	// 次へ進むのはスクロールを待たずに決める（タブが裏だと、見えている1枚の判定が届かないため）。
	// 裏ではなめらかに動かさない。戻ったときに途中の切り抜きを通って、次々に読み込まないように
	const pendingGo = useRef<{ to: number; from: number } | null>(null);
	const go = (i: number) => {
		if (!slides.current[i]) {
			// まだ並べていない先の1枚なら、並べてから進む（下の useLayoutEffect）
			if (looped && i > active) {
				pendingGo.current = { to: i, from: active };
				setReach(i);
			}
			return;
		}
		try {
			if (localStorage.getItem("cool:debug-player") === "1") console.log("[cool-feed]", document.visibilityState, "go", i);
		} catch {
			// 出せなくても進む
		}
		setActive(i);
		slides.current[i]?.scrollIntoView({ behavior: document.visibilityState === "visible" && !reduced ? "smooth" : "auto", block: "start" });
	};
	useLayoutEffect(() => {
		const wait = pendingGo.current;
		if (!wait) return;
		// 待っている間に自分で別の1枚へ動いたら、進めない
		if (wait.from !== active) pendingGo.current = null;
		else if (slides.current[wait.to]) {
			pendingGo.current = null;
			go(wait.to);
		}
	});
	// 区間を流し終えたら次の切り抜きへ（最後のあとは下に足した一周目が続く）。設定で切っているときと、1件しかないときはその区間をくり返す
	const advance = autoNext.use();
	// 自動で進んだ先。案内では、自分で進んだときと見分ける
	const autoTo = useRef<number | null>(null);
	const next =
		advance && looped
			? () => {
					autoTo.current = active + 1;
					go(active + 1);
				}
			: undefined;
	const current = shown?.[active]?.m ?? null;
	const activeId = current?.id;
	const activeRound = shown?.[active]?.round ?? 0;
	useEffect(() => {
		if (!arrivedId && activeId !== undefined) lastSpot = { tab, id: activeId, round: activeRound };
	}, [arrivedId, tab, activeId, activeRound]);
	const currentVideo = current ? videoOf(current) : null;

	// 初めての人への案内：聴く → なぞって次の曲 → 2曲目でリアクション → 下の✂。できた操作の案内は出さない
	const arrivedNow = activeId !== undefined && activeId === arrivedMomentId && activeRound === 0;
	const tourStep = ((): TourStep | null => {
		if (!current) return null;
		if (onHold) return currentVideo ? "listen" : null;
		if (!touring) return null;
		if (!moved && !heard && videoMuted && currentVideo) return "sound";
		// 届いた切り抜きは、聴き終わると「お返しに1曲送る」が出るので、次の曲へは誘わない
		if (arrivedNow) return null;
		if (tourLeg === "cut") return "cut";
		if (tourLeg === "reacted") return null;
		if (clipsSeen >= (moved ? TOUR_REACT_AT : TOUR_REACT_IDLE)) return "react";
		return !moved && looped ? "swipe" : null;
	})();
	const endTour = () => {
		markGuideSeen();
		setTouring(false);
	};
	const goLeg = (leg: TourLeg) => {
		feedTour.leg = leg;
		setTourLeg(leg);
	};
	// 前に切り抜いた人は、✂へ誘わずに終わる
	const inviteToCut = () => (cutGuideSeen() ? endTour() : goLeg("cut"));
	const onTourReact = () => {
		track("guide", { detail: "react" });
		if (cutGuideSeen()) endTour();
		else goLeg("reacted");
	};
	useEffect(() => {
		if (tourLeg !== "reacted") return;
		const t = setTimeout(() => {
			feedTour.leg = "cut";
			setTourLeg("cut");
		}, TOUR_CUT_MS);
		return () => clearTimeout(t);
	}, [tourLeg]);
	// メニューの✂はこのページの外にあるので、印を付けて CSS で囲む
	useEffect(() => {
		if (tourStep !== "cut") return;
		document.documentElement.dataset.tour = "cut";
		return () => {
			delete document.documentElement.dataset.tour;
		};
	}, [tourStep]);
	const onVideoMuted = (muted: boolean) => {
		setVideoMuted(muted);
		if (!touring || heard === !muted) return;
		// 音つきの再生をブラウザに止められたときは、もう一度「音を出す」を出す
		feedTour.heard = !muted;
		setHeard(!muted);
		if (!muted) track("guide", { detail: "sound" });
	};
	const reactShown = useRef(false);
	const cutShown = useRef(false);
	const tourAt = useRef(active);
	useEffect(() => {
		if (!touring || activeId === undefined) return;
		if (tourAt.current !== active) {
			tourAt.current = active;
			if (autoTo.current !== active && !feedTour.moved) {
				feedTour.moved = true;
				setMoved(true);
				track("guide", { detail: "swipe" });
			}
			autoTo.current = null;
			// ✂の案内は1枚だけ。押さずに進んだら終わる
			if (cutShown.current) {
				endTour();
				return;
			}
			// リアクションの案内も1枚だけ。押さずに進んだら、次は✂へ誘う
			if (reactShown.current) {
				inviteToCut();
				return;
			}
		}
		feedTour.clips.add(activeId);
		setClipsSeen(feedTour.clips.size);
	}, [touring, active, activeId]);
	useEffect(() => {
		if (tourStep !== "react" && tourStep !== "cut") return;
		const shownRef = tourStep === "cut" ? cutShown : reactShown;
		const t = setTimeout(() => {
			shownRef.current = true;
		}, TOUR_SHOWN_MS);
		return () => clearTimeout(t);
	}, [tourStep, active]);

	// プレーヤーに渡す切り抜き。動画のない1枚に来ても、プレーヤーは消さずに前の動画のまま止めておく
	const [stageClip, setStageClip] = useState<FeedMoment | null>(null);
	if (current && currentVideo && current !== stageClip) setStageClip(current);

	// 同じ動画の別の切り抜きに移ったときは、読み込み直さないのでその区間の頭へ動かす。動画のない切り抜きでは止める
	const last = useRef<{ key: string; video: string | null } | null>(null);
	const activeKey = current ? `${active}:${current.id}` : null;
	useEffect(() => {
		if (!activeKey || !current) return;
		const prev = last.current;
		last.current = { key: activeKey, video: currentVideo };
		if (!currentVideo) player.current?.pause();
		else if (prev && prev.key !== activeKey && prev.video === currentVideo) player.current?.playFrom(current.seconds);
		// oxlint-disable-next-line react/exhaustive-deps -- 今の1枚が変わったときだけ動かす
	}, [activeKey]);

	// プレーヤーを、今の1枚の動画の枠にぴったり重ねる（DOM を動かすと iframe が読み込み直されるので、位置だけ合わせる）
	useLayoutEffect(() => {
		const root = box.current;
		const el = stage.current;
		if (!root || !el) return;
		const place = () => {
			const slot = slides.current[active]?.querySelector<HTMLElement>(".video");
			if (!slot || !currentVideo) {
				el.style.visibility = "hidden";
				return;
			}
			let top = 0;
			let left = 0;
			for (let n: HTMLElement | null = slot; n && n !== root; n = n.offsetParent as HTMLElement | null) {
				top += n.offsetTop;
				left += n.offsetLeft;
			}
			Object.assign(el.style, {
				visibility: "visible",
				top: `${top}px`,
				left: `${left}px`,
				width: `${slot.offsetWidth}px`,
				height: `${slot.offsetHeight}px`,
				borderRadius: getComputedStyle(slot).borderRadius,
			});
		};
		place();
		const ro = new ResizeObserver(place);
		ro.observe(root);
		const slide = slides.current[active];
		if (slide) ro.observe(slide);
		return () => ro.disconnect();
		// お返しに替わると、枠の大きさは同じまま位置だけ動くので、そのときも合わせ直す
		// 使い方ガイドを閉じるとプレーヤーが置かれるので、そのときも合わせる
		// 「流せません」の文が出たときも、中身が動く
	}, [active, shown, currentVideo, replyTo, reacting, dead, noPlayer]);
	useEffect(() => {
		if (activeId) track("feed_view", { momentId: activeId, detail: tab });
	}, [activeId, active, tab]);
	useEffect(() => {
		if (!current || onHold) return;
		const { song, seconds, endSeconds } = current;
		const timer = setTimeout(() => rememberHeard({ song, youtubeId: current.youtubeId ?? null, seconds, endSeconds }), HEARD_AFTER);
		return () => clearTimeout(timer);
		// oxlint-disable-next-line react/exhaustive-deps -- 今の1枚が変わったときと、流し始めたときだけ数え直す
	}, [activeId, onHold]);
	// 設定の回数（1〜3回）流し終えたら次へ
	const repeat = repeatCount.use();
	const loops = useRef<{ key: string | null; n: number }>({ key: null, n: 0 });
	// 流せない動画は次へ送る。全部流せないとき（通信や設定のせい）に回り続けないよう、流せたものがないまま1周したら止める
	const skips = useRef(0);
	const unplayable = () => {
		if (activeId === undefined) return;
		track("play_fail", { momentId: activeId, detail: "video" });
		setDead(activeId);
		// 届いた切り抜きは、黙って別の人の切り抜きに替えない
		if (arrivedNow || !next || skips.current >= (list?.length ?? 0)) return;
		skips.current += 1;
		next();
	};
	const noApi = () => {
		track("play_fail", { momentId: activeId, detail: "api" });
		setNoPlayer(true);
	};
	const listen = () => {
		track("play_tap", { momentId: activeId, detail: tab });
		player.current?.listen();
	};
	// 流れ始めたことを、1枚につき1回だけ記録する。読み込み中も「流れている」と届くので、位置が進むまで待つ
	const started = useRef<{ key: string; from: number; sent: boolean } | null>(null);
	const onTick = (t: number, playing: boolean) => {
		playhead.set(t, playing);
		if (!playing || !activeKey || !currentVideo) return;
		const s = started.current;
		if (s?.key !== activeKey) {
			started.current = { key: activeKey, from: t, sent: false };
			return;
		}
		if (s.sent) return;
		if (t <= s.from) {
			s.from = t;
			return;
		}
		s.sent = true;
		track("play_start", { momentId: activeId, detail: tab });
	};
	const ended = () => {
		skips.current = 0;
		if (activeId) track("feed_complete", { momentId: activeId, detail: tab });
		loops.current = { key: activeKey, n: loops.current.key === activeKey ? loops.current.n + 1 : 1 };
		// 届いた切り抜きは、聴き終わっても次へ送らずに「お返し」を出す
		if (activeId !== undefined && arrivedNow) {
			// 音を出すまでは聴いていないので、お返しをすすめずに同じところをくり返す
			if (tourStep !== "sound") setReplyTo(activeId);
			return;
		}
		// 「友だちに送る」や一言の全文を開いている間は、次へ送らない
		if (!document.querySelector("dialog[open]") && loops.current.n >= repeat) next?.();
	};

	const pickTab = (t: Tab) => {
		setTab(t);
		setTries(0);
		setActive(0);
		box.current?.scrollTo({ top: 0 });
	};

	// ↑↓キーでも前後へ（入力中は動かさない）
	const goRef = useRef(go);
	// oxlint-disable-next-line react/refs -- キー操作から最新の go と今の1枚を呼ぶため
	goRef.current = go;
	const activeRef = useRef(active);
	// oxlint-disable-next-line react/refs -- 同上
	activeRef.current = active;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement | null;
			if (t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.getAttribute("role") === "slider")) return;
			if (document.querySelector("dialog[open]")) return;
			if (e.key === "ArrowDown") {
				e.preventDefault();
				goRef.current(activeRef.current + 1);
			} else if (e.key === "ArrowUp") {
				e.preventDefault();
				goRef.current(Math.max(0, activeRef.current - 1));
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const seek = (t: number) => {
		playhead.seek(t);
		player.current?.playFrom(t);
	};

	// 聴いていたところの続きから切り抜けるように、今の位置を付けて開く
	const cutFromHere = (e: MouseEvent, m: FeedMoment) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		// めくった直後は、前の1枚の位置が残っていることがある
		const at = Math.min(m.endSeconds, Math.max(m.seconds, playhead.get()));
		navigate(cutPath(m.song.id, videoOf(m), Math.floor(at)));
	};

	return (
		<>
			<header className="feed-head">
				<Link to="/" className="feed-logo" aria-label="モルソ">
					<Logo onSky />
				</Link>
				<div className="seg fd-tabs" role="tablist" aria-label="並び">
					<button type="button" role="tab" aria-selected={tab === "new"} onClick={() => pickTab("new")}>
						新着
					</button>
					<button type="button" role="tab" aria-selected={tab === "top"} onClick={() => pickTab("top")}>
						今週の人気
					</button>
				</div>
				<span className="fd-keys desk-only">↑ ↓ キーでも前後へ</span>
				<span className="sp-only">
					<SettingsButton />
				</span>
			</header>

			{/* スマホのブラウザは、いちばん上で下に引っぱると読み直す */}
			<PullToRefresh
				enabled={!wide}
				scroller={feedScroller}
				onRefresh={() => {
					setTries(0);
					return fetched.reload();
				}}
			/>
			<div className="feedbox" ref={box} role="feed" aria-label="切り抜き" aria-busy={!list}>
				{fetched.error && <p className="error slide">{fetched.error}</p>}
				{(!list || (list.length === 0 && more)) && !fetched.error && <p className="muted slide">読み込み中…</p>}
				{/* 使い方ガイドは動画の上に重なるので、閉じるまで動画を流さない */}
				{stageClip && (
					<Stage
						m={stageClip}
						stage={stage}
						player={player}
						muted={videoMuted}
						waiting={onHold}
						waitForTap={touring && !heard && active === 0}
						onWaiting={setOnHold}
						onListen={listen}
						onTick={onTick}
						onMuted={onVideoMuted}
						onEnd={ended}
						onUnplayable={unplayable}
						onApiError={noApi}
					/>
				)}
				{list && list.length === 0 && !more && (
					<div className="slide" style={{ justifyContent: "center", alignItems: "center", textAlign: "center" }}>
						<EmptyArt size={140} />
						<p className="muted">まだ切り抜きがありません。</p>
						<Link to="/post" className="btn dark">
							切り抜く
						</Link>
					</div>
				)}
				{shown?.map(({ m, round }, i) => {
					const k = kindOf(m.kind);
					const len = songLength(m.song);
					const isArrived = round === 0 && m.id === arrivedMomentId;
					const isActive = i === active;
					// 今週の人気は、並びの順がそのまま順位
					const rank = tab === "top" && list ? (i % list.length) + 1 : null;
					const songLink = cutPath(m.song.id, m.youtubeId);
					const step = isActive ? tourStep : null;
					const reactions = (
						<ReactStep on={step === "react"} onReact={onTourReact}>
							<ReactionBar momentId={m.id} counts={m.reactions} variant="cards" />
						</ReactStep>
					);
					const actions = (
						<div className="fd-actions">
							<button type="button" className="btn yellow fd-cut" onClick={() => setSendAt(i)}>
								<Send size={18} aria-hidden="true" />
								友だちに送る
							</button>
							<VolumeControl videoMuted={videoMuted} onUnmuteVideo={() => player.current?.unmute()} />
							<Link to={songLink} className="fd-round" aria-label="この曲で切り抜く" onClick={(e) => isActive && cutFromHere(e, m)}>
								<Scissors size={19} aria-hidden="true" />
							</Link>
							<button
								type="button"
								className="fd-round"
								data-more
								aria-label="その他"
								aria-expanded={menuAt === i}
								onClick={() => setMenuAt(menuAt === i ? null : i)}
							>
								<Ellipsis size={20} aria-hidden="true" />
							</button>
							<MomentActions moment={m} song={m.song} open={menuAt === i} onClose={() => setMenuAt(null)} wide={wide} />
							{sendAt === i && <SendSheet moment={m} song={m.song} onClose={() => setSendAt(null)} />}
						</div>
					);
					const replying = isArrived && replyTo === m.id && reacting !== m.id;
					const under = replying ? (
						<ReplyCard song={m.song} video={m.youtubeId} onReact={() => setReacting(m.id)} />
					) : step === "listen" ? (
						<ListenStep onListen={listen} />
					) : step === "sound" ? (
						<SoundStep onSound={() => player.current?.unmute()} />
					) : step === "swipe" ? (
						<SwipeStep wide={wide} onNext={() => go(i + 1)} />
					) : (
						<CutStep on={step === "cut"} wide={wide}>
							{reactions}
							{actions}
						</CutStep>
					);
					const upcoming =
						wide && list && Math.abs(i - active) <= 1
							? Array.from({ length: Math.max(0, Math.min(UPCOMING, looped && !more ? UPCOMING : list.length - 1 - i)) }, (_, n) => {
									const at = i + n + 1;
									return { at, m: looped && !more ? list[at % list.length] : list[at] };
								}).filter((x) => x.m)
							: [];
					return (
						<article
							key={`${tab}-${round}-${m.id}`}
							className="slide"
							data-index={i}
							ref={(el) => {
								slides.current[i] = el;
							}}
							aria-label={`${isArrived ? "届いた切り抜き " : ""}${m.song.title} ${clock(m.seconds)}から`}
						>
							<div className="fd-main">
								<div className="slide-video">
									<SlideVideo m={m} active={isActive} />
								</div>
								<Progress m={m} live={isActive} rank={rank} onSeek={seek} />

								<section className={`slide-info fd-card ${isArrived ? "arrived" : ""} ${replying ? "replying" : ""}`}>
									<div className="fd-top">
										<ClipDial
											live={isActive && !!videoOf(m) && dead !== m.id && !noPlayer}
											size={wide ? 212 : replying ? 84 : 148}
											len={len}
											start={m.seconds}
											end={m.endSeconds}
											art={m.song.artworkUrl}
										/>
										<div className="fd-meta">
											<div className="num fd-range">
												{clock(m.seconds)} – {clock(m.endSeconds)}
											</div>
											<div className="fd-tags">
												<span className="fd-chip">{k.label}</span>
												<span className="num sub">{m.endSeconds - m.seconds}秒</span>
												{isArrived && <span className="arrived-tag">届いた切り抜き</span>}
											</div>
											<Link to={momentPath(m.song.id, m.seconds, m.endSeconds, m.youtubeId)} state={{ song: m.song }} className="fd-song">
												<span className="title ellipsis">{m.song.title}</span>
												<ChevronRight size={14} aria-hidden="true" />
												<span className="sub small ellipsis fd-artist">{m.song.artistName}</span>
											</Link>
										</div>
									</div>
									{isActive && videoOf(m) && (dead === m.id || noPlayer) && (
										<p className="small sub fd-dead" role="status">
											{noPlayer ? "YouTube を読み込めませんでした。" : "この動画は、いまここでは流せません。"}
											<a href={`https://www.youtube.com/watch?v=${videoOf(m)}&t=${m.seconds}s`} target="_blank" rel="noopener noreferrer">
												YouTube で開く
											</a>
										</p>
									)}
									{(wide || !replying) && m.body && <Note body={m.body} />}
									{!wide && under}

									{isArrived && !replying && arrived && arrived.others.length > 0 && (
										<div className="arrived-others">
											<span className="small sub">この曲のほかの切り抜き</span>
											{arrived.others.map((o) => (
												<Link
													key={o.id}
													to={`/c/${o.id}`}
													className="chip"
													onClick={() => {
														// 別の届いた切り抜きへ移ったら、先頭から見せる
														setActive(0);
														box.current?.scrollTo({ top: 0 });
													}}
												>
													{clock(o.seconds)}– {kindOf(o.kind).label}
												</Link>
											))}
										</div>
									)}
								</section>
							</div>

							{wide && (
								<aside className="fd-panel" aria-label="この切り抜きへの反応">
									{under}
									<h2 className="fd-next-head">このあと</h2>
									<Upcoming items={upcoming} onGo={go} />
									<nav className="slide-nav" aria-label="切り抜きの移動">
										<button type="button" className="fd-round fd-prev" aria-label="前の切り抜き" disabled={i === 0} onClick={() => go(i - 1)}>
											<Chevron up />
										</button>
										{looped && (
											<button type="button" className="btn dark next" onClick={() => go(i + 1)}>
												次の切り抜き
												<Chevron />
											</button>
										)}
									</nav>
								</aside>
							)}
						</article>
					);
				})}
			</div>
		</>
	);
};

export default FeedPage;
