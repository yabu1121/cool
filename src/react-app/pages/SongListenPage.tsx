import { AudioLines, Scissors, Send, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { api, clock, cutPath, kindOf, songLength, type Moment, type Song, type SongDetail } from "../api";
import { fetchCached, peek, seenSong } from "../cache";
import { track } from "../track";
import Dial from "../ui/Dial";
import LoadFailed from "../ui/LoadFailed";
import MusicApps from "../ui/MusicApps";
import RangeProgress from "../ui/RangeProgress";
import ReactionBar from "../ui/ReactionBar";
import SendSheet from "../ui/SendSheet";
import { SongHead, SongMore } from "../ui/SongHead";
import { blockedAuthors, visibleTo } from "../ui/store";
import { useSmoothTime } from "../ui/useSmoothTime";
import { useWide } from "../ui/useWide";
import { UnmuteButton } from "../ui/UnmuteButton";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";

// 流す区間。切り抜きから来たときは、一覧から押すまでリンクの区間をそのまま流す
type Clip = { start: number; end: number; video: string | null };

const detailKey = (id: string) => `song:${id}`;
const cachedDetail = (id: string) => {
	const c = peek<SongDetail | { redirect: string }>(detailKey(id));
	return c && !("redirect" in c) ? c : null;
};

const total = (m: Moment) => Object.values(m.reactions ?? {}).reduce((sum, n) => sum + n, 0);

const linkedClip = (params: URLSearchParams): Clip | null => {
	if (!params.has("t") || !params.has("e")) return null;
	const start = Number(params.get("t"));
	const end = Number(params.get("e"));
	if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return null;
	return { start: Math.floor(start), end: Math.ceil(end), video: params.get("v") };
};

const Row = ({ m, on, playing, onPlay }: { m: Moment; on: boolean; playing: boolean; onPlay: () => void }) => (
	<li className={on ? "on" : ""}>
		<button
			type="button"
			className="sl-play"
			aria-pressed={on}
			aria-label={`${clock(m.seconds)}から${clock(m.endSeconds)}、${kindOf(m.kind).label}${m.body ? `、${m.body}` : ""}`}
			onClick={onPlay}
		>
			<span className="sl-line">
				<span className="num sl-range">
					{clock(m.seconds)} – {clock(m.endSeconds)}
				</span>
				<span className="sl-chip">{kindOf(m.kind).label}</span>
				<span className="num sub small">{m.endSeconds - m.seconds}秒</span>
				<AudioLines size={18} className={`sl-wave ${on && playing ? "live" : ""}`} aria-hidden="true" />
			</span>
			{m.body && <span className="sl-body">{m.body}</span>}
		</button>
		<ReactionBar momentId={m.id} counts={m.reactions} />
	</li>
);

const Listen = ({ id }: { id: string }) => {
	const [params] = useSearchParams();
	const location = useLocation();
	const navigate = useNavigate();
	const wide = useWide();
	const blocked = blockedAuthors.use();
	const known = (location.state as { song?: Song } | null)?.song ?? seenSong(id);
	const search = location.search;

	const [detail, setDetail] = useState(() => cachedDetail(id));
	const [error, setError] = useState<string | null>(null);
	const [tries, setTries] = useState(0);
	const [linked, setLinked] = useState(() => linkedClip(params));
	const [playingId, setPlayingId] = useState<number | null>(null);
	const [now, setNow] = useState(0);
	const [jumps, setJumps] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	// 流せなかった動画
	const [broken, setBroken] = useState<string | null>(null);
	// 「友だちに送る」を開いている切り抜き
	const [sending, setSending] = useState<Moment | null>(null);
	const player = useRef<PlayerHandle>(null);
	const smooth = useSmoothTime(now, playing, jumps);

	useEffect(() => {
		let on = true;
		fetchCached(detailKey(id), () => api.song(id, known))
			.then((d) => {
				if (!on) return;
				if ("redirect" in d) navigate(`/songs/${d.redirect}${search}`, { replace: true });
				else {
					setDetail(d);
					setError(null);
				}
			})
			.catch((e: Error) => on && setError(e.message));
		return () => {
			on = false;
		};
	}, [id, known, navigate, search, tries]);

	const fromLink = params.has("t");
	useEffect(() => {
		track("song_open", { songId: id, detail: fromLink ? "link" : "" });
	}, [id, fromLink]);

	// 反応の多い順（同じなら区間の前から）
	const moments = useMemo(
		() => visibleTo([...(detail?.moments ?? [])], blocked).sort((a, b) => total(b) - total(a) || a.seconds - b.seconds),
		[detail, blocked],
	);

	// いちばん反応の多い切り抜きから流す。裏で読み直して並びが変わっても、流しているものは変えない
	if (!linked && playingId === null && moments.length > 0) setPlayingId(moments[0].id);

	const song = detail?.song ?? (known?.id === id ? known : null);
	if (!song) return error ? <LoadFailed message={error} onRetry={() => setTries((n) => n + 1)} /> : <p className="muted wrap">読み込み中…</p>;

	const videoOf = (m: Moment) => m.youtubeId ?? song.youtubeId ?? null;
	const picked = moments.find((m) => m.id === playingId) ?? null;
	const clip: Clip | null = picked
		? { start: picked.seconds, end: picked.endSeconds, video: videoOf(picked) }
		: linked && { ...linked, video: linked.video ?? song.youtubeId ?? null };
	const video = clip?.video && clip.video !== broken ? clip.video : null;
	const isOn = (m: Moment) => (picked ? picked.id === m.id : !!clip && m.seconds === clip.start && m.endSeconds === clip.end && videoOf(m) === clip.video);

	const seek = (t: number) => {
		setNow(t);
		setJumps((n) => n + 1);
		player.current?.playFrom(t);
	};
	const play = (m: Moment) => {
		setLinked(null);
		setPlayingId(m.id);
		// 同じ動画なら頭へ送る。違う動画は、プレーヤーが読み込み直して始まりから流す
		if (videoOf(m) === video) seek(m.seconds);
		else {
			setNow(m.seconds);
			setBroken(null);
		}
	};
	const toggle = () => player.current?.toggle();

	const emptyText = !detail
		? "動画を読み込み中…"
		: clip?.video && clip.video === broken
			? "この動画は再生できません"
			: moments.length === 0
				? "まだ切り抜かれていません"
				: "この曲の動画はまだありません";

	const screen = (
		<div className="sg-video sl-video">
			{detail && video && clip ? (
				<div className="video tappable" onClick={toggle}>
					<YouTubePlayer
						ref={player}
						videoId={video}
						startAt={clip.start}
						loop={clip}
						onTick={(t, p) => {
							setNow(t);
							setPlaying(p);
						}}
						onMuted={setMuted}
						onUnplayable={() => {
							setBroken(video);
							setPlaying(false);
						}}
					/>
				</div>
			) : (
				<div className="video">
					<div className="poster">
						{song.artworkUrl && <img src={song.artworkUrl} alt="" />}
						<span>{emptyText}</span>
					</div>
				</div>
			)}
		</div>
	);

	const dial = (
		<Dial
			size={wide ? 200 : 132}
			len={songLength(song)}
			start={clip?.start ?? -1}
			end={clip?.end ?? -1}
			others={moments.filter((m) => !isOn(m)).map((m) => [m.seconds, m.endSeconds] as [number, number])}
			art={song.artworkUrl}
			now={video ? now : -1}
			playing={playing}
		/>
	);

	// 送るのは、いま流している切り抜き。まだ切り抜きがない曲では「この曲で切り抜く」だけを出す
	const current = moments.find(isOn) ?? null;
	const actions = (
		<div className="sl-actions">
			{current && (
				<button type="button" className="btn yellow sl-cut" onClick={() => setSending(current)}>
					<Send size={18} aria-hidden="true" />
					友だちに送る
				</button>
			)}
			<Link to={cutPath(id)} state={{ song }} className={`btn sl-cut ${current ? "pale" : "yellow"}`}>
				<Scissors size={18} aria-hidden="true" />
				この曲で切り抜く
			</Link>
		</div>
	);
	const apps = (
		<div className="sl-apps">
			<MusicApps song={song} />
		</div>
	);

	const list = (
		<section className="sl-list" aria-labelledby="sl-title">
			<h2 id="sl-title" className="sg-clips-title">
				この曲の切り抜き
			</h2>
			{moments.length === 0 ? (
				<p className="muted">{detail ? "まだ切り抜かれていません" : "読み込み中…"}</p>
			) : (
				<ul>
					{moments.map((m) => (
						<Row key={m.id} m={m} on={isOn(m)} playing={playing} onPlay={() => play(m)} />
					))}
				</ul>
			)}
		</section>
	);

	return (
		<div className="song-page sg sl" aria-busy={!detail}>
			<div className="sg-main">
				<SongHead song={song} back="/">
					{video && clip && muted && <UnmuteButton onUnmute={() => player.current?.unmute()} />}
					<SongMore song={song} music={false} />
				</SongHead>
				{screen}
				{clip && video && (
					<div className="sl-progress">
						<RangeProgress start={clip.start} end={clip.end} now={smooth} onSeek={seek} />
					</div>
				)}
				<div className="sl-stage">
					{video ? (
						<button type="button" className="sl-dial" aria-label={playing ? "一時停止" : "再生"} onClick={toggle}>
							{dial}
						</button>
					) : (
						dial
					)}
					<div className="sl-side">
						<dl className="sl-stats">
							<div>
								<dt>
									<Scissors size={15} aria-hidden="true" />
									切り抜き
								</dt>
								<dd className="num">{detail ? `${moments.length}本` : "–"}</dd>
							</div>
							<div>
								<dt>
									<Zap size={15} fill="currentColor" aria-hidden="true" />
									反応
								</dt>
								<dd className="num">{detail ? moments.reduce((sum, m) => sum + total(m), 0) : "–"}</dd>
							</div>
						</dl>
						{clip && (
							<p className="num sl-now">
								{clock(clip.start)} – {clock(clip.end)}
							</p>
						)}
						{wide && apps}
					</div>
				</div>
				{error && <p className="error">{error}</p>}
				{!wide && list}
				{!wide && apps}
			</div>
			{wide && (
				<aside className="sg-panel">
					{list}
					{actions}
				</aside>
			)}
			{!wide && <div className="sl-bottom">{actions}</div>}
			{sending && <SendSheet moment={sending} song={song} onClose={() => setSending(null)} />}
		</div>
	);
};

// 曲のページ（聴く画面）：動画 → 区間の中の進み → 円盤と数 → この曲の切り抜き（反応の多い順）→ 音楽アプリ →「友だちに送る」「この曲で切り抜く」。iOS の SongDetailView と同じ形
const SongListenPage = () => {
	const { id = "" } = useParams();
	const [params] = useSearchParams();
	// 前に配ったリンクのうち、始まりだけのもの（?t=）は切り抜く画面のもの
	if (params.has("t") && !params.has("e")) return <Navigate to={`/songs/${id}/cut?${params}`} replace />;
	return <Listen key={`${id}?${params}`} id={id} />;
};

export default SongListenPage;
