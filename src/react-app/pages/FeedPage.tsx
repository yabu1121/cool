import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, clock, kindOf, songLength, type FeedMoment, type Moment } from "../api";
import { fetchCached, peek, rememberSongs, useCached } from "../cache";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";
import Dial from "../ui/Dial";
import { Chevron, Play, Wave } from "../ui/Icons";
import MomentMenu from "../ui/MomentMenu";
import SettingsButton from "../ui/SettingsButton";
import Logo from "../ui/Logo";
import ReactionBar from "../ui/ReactionBar";
import { autoNext, blockedAuthors, repeatCount, visibleTo, volume } from "../ui/store";
import VolumeControl from "../ui/VolumeControl";
import EmptyArt from "../ui/EmptyArt";
import { track } from "../track";

type Tab = "new" | "top";

// 届いた切り抜き（/c/:id から来たとき）。フィードの先頭に置き、同じ曲のほかの切り抜きも出す
type Arrived = { id: string; m: FeedMoment | null; others: Moment[] };

const keyOf = (tab: Tab) => (tab === "new" ? "feed:new" : "rank:moments:week:all");
const loadFeed = (tab: Tab) => () =>
	(tab === "new" ? api.feed() : api.rankMoments("week", "all")).then((r) => {
		rememberSongs(r.moments.map((m) => m.song));
		return r;
	});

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
const OTHERS_MAX = 3;

const videoOf = (m: FeedMoment) => m.youtubeId ?? m.song.youtubeId ?? null;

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
	onMuted: (muted: boolean) => void;
	onEnd: () => void;
	onSkip?: () => void;
};

// フィードのプレーヤーは1つだけ。切り抜きが変わっても作り直さず、次の動画を読み込む。
// 作り直すと iPhone では切り抜きごとにタップが要り、裏のタブでは古いプレーヤーの音が残ることがあるため
const Stage = ({ m, stage, player, muted, onMuted, onEnd, onSkip }: StageProps) => {
	const [now, setNow] = useState(m.seconds);
	const range = useMemo(() => ({ start: m.seconds, end: m.endSeconds }), [m.seconds, m.endSeconds]);
	const level = volume.use();
	return (
		<div ref={stage} className="video tappable feed-stage" onClick={() => (muted ? player.current?.unmute() : player.current?.toggle())}>
			<YouTubePlayer
				ref={player}
				videoId={videoOf(m)!}
				startAt={m.seconds}
				loop={range}
				onTick={(t) => setNow(t)}
				onMuted={onMuted}
				onUnplayable={() => onSkip?.()}
				onLoopEnd={onEnd}
				volume={level}
			/>
			{muted && (
				<button
					type="button"
					className="btn white unmute"
					onClick={(e) => {
						e.stopPropagation();
						player.current?.unmute();
					}}
				>
					タップで音を出す
				</button>
			)}
			<span className="sr-only">{clock(now)}</span>
		</div>
	);
};

const FeedPage = () => {
	const { id: arrivedId } = useParams();
	const [arrivedState, setArrived] = useState<Arrived | null>(null);
	const arrived = arrivedId && arrivedState?.id === arrivedId ? arrivedState : null;
	// 戻ってきたときは、前に見ていたタブと1枚から（届いた切り抜きから来たときは先頭から）
	const [spot] = useState(() => {
		if (arrivedId || !lastSpot) return null;
		const cached = peek<{ moments: FeedMoment[] }>(keyOf(lastSpot.tab));
		return cached ? { tab: lastSpot.tab, active: spotIndex(visibleTo(cached.moments, blockedAuthors.get()), lastSpot) } : null;
	});
	const [tab, setTab] = useState<Tab>(spot?.tab ?? "new");
	const feedKey = keyOf(tab);
	const fetched = useCached<{ moments: FeedMoment[] }>(feedKey, loadFeed(tab));
	const [active, setActive] = useState(spot?.active ?? 0);
	const blocked = blockedAuthors.use();
	const slides = useRef<(HTMLElement | null)[]>([]);
	const box = useRef<HTMLDivElement>(null);
	const player = useRef<PlayerHandle>(null);
	const stage = useRef<HTMLDivElement>(null);
	const [videoMuted, setVideoMuted] = useState(false);

	// 出す一覧。見ている途中に読み直した一覧が届いても並びは変えない（今の1枚が別の切り抜きに入れ替わらないように）。先頭にいるときはそのまま差し替える
	const [held, setHeld] = useState<{ key: string; from: FeedMoment[]; list: FeedMoment[] } | null>(null);
	const fresh = fetched.data?.moments;
	if (fresh && (held?.key !== feedKey || held.from !== fresh)) {
		const keep = held?.key === feedKey && active > 0;
		setHeld({ key: feedKey, from: fresh, list: keep ? refreshed(held.list, fresh) : fresh });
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
	const looped = (list?.length ?? 0) > 1;
	// 最後に近づいたら、同じ並びをもう一周ぶん後ろに足す（最初へ巻き戻さず、下へ流れ続ける）
	const rounds = list && looped ? Math.floor((active + 2) / list.length) + 1 : 1;
	const shown = useMemo(() => {
		if (!list) return null;
		if (!looped) return list.map((m) => ({ m, round: 0 }));
		return Array.from({ length: rounds }, (_, round) => list.map((m) => ({ m, round }))).flat();
	}, [list, looped, rounds]);

	useEffect(() => {
		const root = box.current;
		if (!root || !shown) return;
		// 付けた直後の最初の通知は、今見えている1枚を知らせるだけなので使わない。
		// 使うと、下に並びを足したとき（スクロールが動かない裏のタブなど）に、前の1枚へ戻ってしまう
		let first = true;
		const io = new IntersectionObserver(
			(entries) => {
				if (first) {
					first = false;
					return;
				}
				for (const e of entries) {
					if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
				}
			},
			{ root, threshold: 0.6 },
		);
		for (const el of slides.current) if (el) io.observe(el);
		return () => io.disconnect();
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
	const go = (i: number) => {
		if (!slides.current[i]) return;
		try {
			if (localStorage.getItem("cool:debug-player") === "1") console.log("[cool-feed]", document.visibilityState, "go", i);
		} catch {
			// 出せなくても進む
		}
		setActive(i);
		slides.current[i]?.scrollIntoView({ behavior: document.visibilityState === "visible" ? "smooth" : "auto", block: "start" });
	};
	// 区間を流し終えたら次の切り抜きへ（最後のあとは下に足した一周目が続く）。設定で切っているときと、1件しかないときはその区間をくり返す
	const advance = autoNext.use();
	const next = advance && looped ? () => go(active + 1) : undefined;
	const current = shown?.[active]?.m ?? null;
	const activeId = current?.id;
	const activeRound = shown?.[active]?.round ?? 0;
	useEffect(() => {
		if (!arrivedId && activeId !== undefined) lastSpot = { tab, id: activeId, round: activeRound };
	}, [arrivedId, tab, activeId, activeRound]);
	const currentVideo = current ? videoOf(current) : null;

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
	}, [active, shown, currentVideo]);
	useEffect(() => {
		if (activeId) track("feed_view", { momentId: activeId, detail: tab });
	}, [activeId, active, tab]);
	// 設定の回数（1〜3回）流し終えたら次へ
	const repeat = repeatCount.use();
	const loops = useRef<{ key: string | null; n: number }>({ key: null, n: 0 });
	const ended = () => {
		if (activeId) track("feed_complete", { momentId: activeId, detail: tab });
		loops.current = { key: activeKey, n: loops.current.key === activeKey ? loops.current.n + 1 : 1 };
		if (loops.current.n >= repeat) next?.();
	};

	const pickTab = (t: Tab) => {
		setTab(t);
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

	return (
		<>
			<header className="feed-head">
				<Link to="/" className="feed-logo" aria-label="cool">
					<Logo size={24} waveColor="#FFFFFF" />
				</Link>
				<div className="row" style={{ gap: 8 }}>
					<VolumeControl videoMuted={videoMuted} onUnmuteVideo={() => player.current?.unmute()} />
					<div className="seg light" role="tablist" aria-label="並び">
						<button type="button" role="tab" aria-selected={tab === "new"} onClick={() => pickTab("new")}>
							新着
						</button>
						<button type="button" role="tab" aria-selected={tab === "top"} onClick={() => pickTab("top")}>
							今週の人気
						</button>
					</div>
					<span className="sp-only">
						<SettingsButton />
					</span>
				</div>
			</header>

			<div className="feedbox" ref={box} role="feed" aria-label="切り抜き" aria-busy={!list}>
				{fetched.error && <p className="error slide">{fetched.error}</p>}
				{!list && !fetched.error && <p className="muted slide">読み込み中…</p>}
				{stageClip && <Stage m={stageClip} stage={stage} player={player} muted={videoMuted} onMuted={setVideoMuted} onEnd={ended} onSkip={next} />}
				{list && list.length === 0 && (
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
							<div className="slide-video boom">
								<SlideVideo m={m} active={i === active} />
							</div>

							<section className={`card slide-info boom ${isArrived ? "arrived" : ""}`} style={{ animationDelay: "0.1s" }}>
								<div className="row" style={{ gap: 16 }}>
									<Dial size={120} len={len} start={m.seconds} end={m.endSeconds} art={m.song.artworkUrl} playing={i === active} />
									<div className="stack" style={{ gap: 10, minWidth: 0 }}>
										<div className="time-big">
											{clock(m.seconds)}
											<Wave width={22} />
											{clock(m.endSeconds)}
										</div>
										<div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
											<span className="chip">{k.label}</span>
											{isArrived && <span className="arrived-tag">届いた切り抜き</span>}
										</div>
										<Link to={`/songs/${m.song.id}`} style={{ color: "var(--ink)", minWidth: 0 }}>
											<span className="title ellipsis">{m.song.title}</span>
											<span className="sub small ellipsis" style={{ display: "block" }}>
												{m.song.artistName}
											</span>
										</Link>
									</div>
								</div>

								{m.body && <p className="slide-body">{m.body}</p>}

								<ReactionBar momentId={m.id} counts={m.reactions} />

								<div className="row">
									<Link to={`/songs/${m.song.id}${m.youtubeId ? `?v=${m.youtubeId}` : ""}`} className="btn small yellow">
										この曲で切り抜く
									</Link>
									<MomentMenu moment={m} song={m.song} />
								</div>

								{isArrived && arrived && arrived.others.length > 0 && (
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

								<nav className="slide-nav" aria-label="切り抜きの移動" style={{ marginTop: "auto" }}>
									{i > 0 && (
										<button type="button" className="icon-btn" style={{ background: "var(--gray)" }} aria-label="前の切り抜き" onClick={() => go(i - 1)}>
											<Chevron up />
										</button>
									)}
									{looped && (
										<button type="button" className="btn dark next" onClick={() => go(i + 1)}>
											次の切り抜き
											<Chevron />
										</button>
									)}
								</nav>
							</section>
						</article>
					);
				})}
			</div>
		</>
	);
};

export default FeedPage;
