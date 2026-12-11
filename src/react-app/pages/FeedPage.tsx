import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { api, clock, kindOf, songLength, type FeedMoment } from "../api";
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

type Tab = "new" | "top";

type SlideProps = {
	m: FeedMoment;
	active: boolean;
	player: RefObject<PlayerHandle | null>;
	muted: boolean;
	onMuted: (muted: boolean) => void;
	onEnd?: () => void;
};

const SlideVideo = ({ m, active, player, muted, onMuted, onEnd }: SlideProps) => {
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
				onUnplayable={() => onEnd?.()}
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

	const list = useMemo(() => (loaded.tab === tab && loaded.list ? visibleTo(loaded.list, blocked) : null), [loaded, tab, blocked]);

	useEffect(() => {
		const root = box.current;
		if (!root || !list) return;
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
	}, [list]);

	const go = useCallback((i: number) => slides.current[i]?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
	// 区間を流し終えたら次の切り抜きへ。最後なら最初へ。設定で切っているときと、1件しかないときはその区間をくり返す
	const advance = autoNext.use();
	const count = list?.length ?? 0;
	const next = advance && count > 1 ? () => go(active + 1 < count ? active + 1 : 0) : undefined;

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
				{list?.map((m, i) => {
					const k = kindOf(m.kind);
					const len = songLength(m.song);
					return (
						<article
							key={`${tab}-${m.id}`}
							className="slide"
							data-index={i}
							ref={(el) => {
								slides.current[i] = el;
							}}
							aria-label={`${m.song.title} ${clock(m.seconds)}から`}
						>
							<div className="slide-video boom">
								<SlideVideo
									m={m}
									active={i === active}
									player={player}
									muted={i === active && videoMuted}
									onMuted={(v) => setMutedAt(v ? i : null)}
									onEnd={next}
								/>
							</div>

							<section className="card slide-info boom" style={{ animationDelay: "0.1s" }}>
								<div className="row" style={{ gap: 16 }}>
									<Dial size={120} len={len} start={m.seconds} end={m.endSeconds} art={m.song.artworkUrl} playing={i === active} />
									<div className="stack" style={{ gap: 10, minWidth: 0 }}>
										<div className="time-big">
											{clock(m.seconds)}
											<Wave width={22} />
											{clock(m.endSeconds)}
										</div>
										<span className="chip" style={{ alignSelf: "flex-start" }}>
											{k.label}
										</span>
										<Link to={`/songs/${m.song.id}`} style={{ color: "var(--ink)", minWidth: 0 }}>
											<span className="title ellipsis">{m.song.title}</span>
											<span className="sub small ellipsis" style={{ display: "block" }}>
												{m.song.artistName}
											</span>
										</Link>
									</div>
								</div>

								<p className="slide-body" style={{ color: m.body ? "var(--ink)" : "var(--sub)" }}>
									{m.body || "一言なし"}
								</p>

								<ReactionBar momentId={m.id} counts={m.reactions} />

								<div className="row">
									<Link to={`/songs/${m.song.id}${m.youtubeId ? `?v=${m.youtubeId}` : ""}`} className="btn small yellow">
										この曲で切り抜く
									</Link>
									<MomentMenu moment={m} song={m.song} />
								</div>

								<nav className="slide-nav" aria-label="切り抜きの移動" style={{ marginTop: "auto" }}>
									{i > 0 && (
										<button type="button" className="icon-btn" style={{ background: "var(--gray)" }} aria-label="前の切り抜き" onClick={() => go(i - 1)}>
											<Chevron up />
										</button>
									)}
									<span className="num small sub">
										{i + 1} / {list.length}
									</span>
									<button type="button" className="btn dark next" onClick={() => go(i + 1 < list.length ? i + 1 : 0)}>
										{i + 1 < list.length ? "次の切り抜き" : "最初に戻る"}
										<Chevron />
									</button>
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
