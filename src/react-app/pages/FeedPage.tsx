import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, clock, kindOf, songLength, type FeedMoment, type Moment } from "../api";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";
import Dial from "../ui/Dial";
import { Chevron, Play, Wave } from "../ui/Icons";
import MomentMenu from "../ui/MomentMenu";
import AccountButton from "../ui/AccountButton";
import Logo from "../ui/Logo";
import ReactionBar from "../ui/ReactionBar";
import { autoNext, blockedAuthors, visibleTo, volume } from "../ui/store";
import VolumeControl from "../ui/VolumeControl";
import EmptyArt from "../ui/EmptyArt";
import { track } from "../track";

type Tab = "new" | "top";

// 届いた切り抜き（/c/:id から来たとき）。フィードの先頭に置き、同じ曲のほかの切り抜きも出す
type Arrived = { id: string; m: FeedMoment | null; others: Moment[] };

const INTRO_KEY = "cool:intro-seen";
const OTHERS_MAX = 3;

// 初めての端末だけ、届いた切り抜きの上に cool の説明を一行出す
const useIntro = () => {
	const [show, setShow] = useState(() => {
		try {
			return !localStorage.getItem(INTRO_KEY);
		} catch {
			return false;
		}
	});
	useEffect(() => {
		try {
			localStorage.setItem(INTRO_KEY, "1");
		} catch {
			// 保存できなくても出すだけ
		}
	}, []);
	return [show, () => setShow(false)] as const;
};

const Intro = ({ onClose }: { onClose: () => void }) => (
	<div className="arrived-intro">
		<span>
			<b>cool</b>　曲のカッケー区間を切り抜いて送り合う
		</span>
		<button type="button" className="icon-btn" aria-label="説明を閉じる" onClick={onClose}>
			×
		</button>
	</div>
);

type SlideProps = {
	m: FeedMoment;
	active: boolean;
	player: RefObject<PlayerHandle | null>;
	muted: boolean;
	onMuted: (muted: boolean) => void;
	onEnd?: () => void;
	onSkip?: () => void;
};

const SlideVideo = ({ m, active, player, muted, onMuted, onEnd, onSkip }: SlideProps) => {
	const [now, setNow] = useState(m.seconds);
	const range = useMemo(() => ({ start: m.seconds, end: m.endSeconds }), [m.seconds, m.endSeconds]);
	const level = volume.use();

	if (!(m.youtubeId ?? m.song.youtubeId)) {
		return (
			<div className="video">
				<div className="video-empty">この曲の動画はまだありません</div>
			</div>
		);
	}

	if (!active) {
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
	}

	return (
		<div className="video tappable" onClick={() => (muted ? player.current?.unmute() : player.current?.toggle())}>
			<YouTubePlayer
				ref={player}
				videoId={(m.youtubeId ?? m.song.youtubeId)!}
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
	const [intro, closeIntro] = useIntro();
	const [tab, setTab] = useState<Tab>("new");
	const [loaded, setLoaded] = useState<{ tab: Tab; list: FeedMoment[] | null; error: string | null }>({
		tab: "new",
		list: null,
		error: null,
	});
	const [active, setActive] = useState(0);
	const blocked = blockedAuthors.use();
	const slides = useRef<(HTMLElement | null)[]>([]);
	const box = useRef<HTMLDivElement>(null);
	const player = useRef<PlayerHandle>(null);
	const [mutedAt, setMutedAt] = useState<number | null>(null);
	const videoMuted = mutedAt === active;

	useEffect(() => {
		let on = true;
		const req = tab === "new" ? api.feed().then((r) => r.moments) : api.rankMoments("week", "all").then((r) => r.moments);
		req.then((list) => on && setLoaded({ tab, list, error: null })).catch((e: Error) => on && setLoaded({ tab, list: null, error: e.message }));
		return () => {
			on = false;
		};
	}, [tab]);

	useEffect(() => {
		if (!arrivedId) return;
		let on = true;
		api
			.moment(arrivedId)
			.then(async (r) => {
				if (!on) return;
				setArrived({ id: arrivedId, m: { ...r.moment, song: r.song }, others: [] });
				track("share_open", { momentId: r.moment.id, songId: r.song.id });
				const detail = await api.song(r.song.id, r.song).catch(() => null);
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
		if (waiting || loaded.tab !== tab || !loaded.list) return null;
		const base = arrived?.m && tab === "new" ? [arrived.m, ...loaded.list.filter((x) => x.id !== arrived.m!.id)] : loaded.list;
		return visibleTo(base, blocked);
	}, [loaded, tab, blocked, arrived, waiting]);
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
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
				}
			},
			{ root, threshold: 0.6 },
		);
		for (const el of slides.current) if (el) io.observe(el);
		return () => io.disconnect();
	}, [shown]);

	const go = useCallback((i: number) => slides.current[i]?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
	// 区間を流し終えたら次の切り抜きへ（最後のあとは下に足した一周目が続く）。設定で切っているときと、1件しかないときはその区間をくり返す
	const advance = autoNext.use();
	const next = advance && looped ? () => go(active + 1) : undefined;
	const activeId = shown?.[active]?.m.id;
	useEffect(() => {
		if (activeId) track("feed_view", { momentId: activeId, detail: tab });
	}, [activeId, active, tab]);
	const ended = () => {
		if (activeId) track("feed_complete", { momentId: activeId, detail: tab });
		next?.();
	};

	const pickTab = (t: Tab) => {
		setTab(t);
		setActive(0);
		box.current?.scrollTo({ top: 0 });
	};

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
						<AccountButton />
					</span>
				</div>
			</header>

			<div className="feedbox" ref={box} role="feed" aria-label="切り抜き" aria-busy={!list}>
				{loaded.error && loaded.tab === tab && <p className="error slide">{loaded.error}</p>}
				{!list && !loaded.error && <p className="muted slide">読み込み中…</p>}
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
							{isArrived && intro && <Intro onClose={closeIntro} />}
							<div className="slide-video boom">
								<SlideVideo
									m={m}
									active={i === active}
									player={player}
									muted={i === active && videoMuted}
									onMuted={(v) => setMutedAt(v ? i : null)}
									onEnd={ended}
									onSkip={next}
								/>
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
