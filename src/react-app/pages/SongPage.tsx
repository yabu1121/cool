import { Clock, Ellipsis, List, Minus, Music, Plus, RotateCcw, RotateCw, Scissors, Share as ShareIcon, SquarePlay } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import {
	api,
	clipUrl,
	clock,
	KINDS,
	shareText,
	kindOf,
	parseClock,
	songLength,
	timeAgo,
	type Kind,
	type Moment,
	type Song,
	type SongDetail,
	type Video,
} from "../api";
import { fetchCached, keep, peek, seenSong } from "../cache";
import YouTubePlayer, { type PlayerHandle, type Range } from "../YouTubePlayer";
import Dial from "../ui/Dial";
import { Back, Check, Chevron, NavIcon, Pause, Play, Share } from "../ui/Icons";
import { NAV_ICONS } from "../ui/navIcons";
import MomentMenu from "../ui/MomentMenu";
import ReactionBar from "../ui/ReactionBar";
import VideoPicker from "../ui/VideoPicker";
import { track } from "../track";
import LoginNudge from "../ui/LoginNudge";
import Consent from "../ui/Consent";
import { useAgreed } from "../ui/agreements";
import Scrubber from "../ui/Scrubber";
import Sheet from "../ui/Sheet";
import { blockedAuthors, visibleTo } from "../ui/store";
import { tokens } from "../ui/tokens";
import { useWide } from "../ui/useWide";
import EmptyArt from "../ui/EmptyArt";

const REACTION_LEAD = 1;
const TAP_LENGTH = 10;
const MIN_TAP_GAP = 2;
const RANGE_MAX = 60;
const SKIP = 5;
// 終わりを直したら、終わりの何秒前から流して確かめるか
const END_PREVIEW = 3;
// 種類は「楽器」と「歌と曲」の2行に分けて、行ごとに同じ幅で並べる
const KIND_ROWS: { label: string; ids: Kind[] }[] = [
	{ label: "楽器", ids: ["guitar", "bass", "drums", "riff"] },
	{ label: "歌と曲", ids: ["vocal", "lyrics", "intro"] },
];
const STEPS = ["ここから", "ここまで", "種類"];

const clampRange = (start: number, end: number, duration: number): Range => {
	const s = Math.max(0, Math.min(Math.floor(start), duration - 1));
	const e = Math.max(s + 1, Math.min(Math.ceil(end), duration, s + RANGE_MAX));
	return { start: s, end: e };
};

type Posted = { moment: Moment; token: string };

// フィードの届いた切り抜きも同じ置き場を使う
const detailKey = (id: string) => `song:${id}`;
const cachedDetail = (id: string) => {
	const c = peek<SongDetail | { redirect: string }>(detailKey(id));
	return c && !("redirect" in c) ? c : null;
};

// 円盤の大きさ。種類を選ぶ段は下の操作が多いので小さく、投稿したあとは少し小さくする
const dialSize = (wide: boolean, step: number) => (wide ? (step === 3 ? 180 : step === 4 ? 220 : 240) : step === 3 ? 128 : 148);

// 5秒戻る・進む。Lucide の回る矢印の下に小さく「5」
const SkipButton = ({ dir, onClick }: { dir: -1 | 1; onClick: () => void }) => (
	<button type="button" className="sg-skip" aria-label={dir < 0 ? "5秒戻る" : "5秒進む"} onClick={onClick}>
		{dir < 0 ? <RotateCcw size={18} aria-hidden="true" /> : <RotateCw size={18} aria-hidden="true" />}
		<span className="num">{SKIP}</span>
	</button>
);

const Steps = ({ step }: { step: number }) => (
	<ol className="sg-steps" aria-label="手順">
		{STEPS.map((label, i) => {
			const n = i + 1;
			return (
				<li key={n} aria-current={Math.min(step, 3) === n ? "step" : undefined} className={step === 4 || n < step ? "done" : n === step ? "now" : ""}>
					<span className="num">{n}</span> {label}
				</li>
			);
		})}
	</ol>
);

// 上の段：戻る・曲名。右側に置くもの（PC はボタン、スマホは切り抜きと「…」）は呼ぶ側から渡す
const SongHead = ({ song, children }: { song: Song; children?: ReactNode }) => (
	<header className="sg-head">
		<Link to="/" className="icon-btn sg-round" aria-label="戻る">
			<Back />
		</Link>
		<div className="sg-title">
			<h1 className="ellipsis">{song.title}</h1>
			<div className="sub ellipsis">{song.artistName}</div>
		</div>
		{children}
	</header>
);

// スマホの「…」：動画を変える・Apple Music・曲を送る
const SongMore = ({ song, onChangeVideo }: { song: Song; onChangeVideo?: () => void }) => {
	const [open, setOpen] = useState(false);
	const [copied, setCopied] = useState(false);
	const send = async () => {
		const url = `${location.origin}/songs/${song.id}`;
		if (navigator.share) await navigator.share({ title: song.title, text: `${song.title} / ${song.artistName}`, url }).catch(() => undefined);
		else {
			await navigator.clipboard.writeText(url).catch(() => undefined);
			setCopied(true);
		}
	};
	return (
		<div className="sg-more">
			<button type="button" className="icon-btn sg-round" aria-label="曲のメニュー" aria-expanded={open} onClick={() => setOpen(!open)}>
				<Ellipsis size={18} aria-hidden="true" />
			</button>
			{open && (
				<>
					<button type="button" className="sg-more-shade" aria-label="閉じる" onClick={() => setOpen(false)} />
					<div className="sg-more-pop" role="menu">
						{onChangeVideo && (
							<button
								type="button"
								role="menuitem"
								onClick={() => {
									setOpen(false);
									onChangeVideo();
								}}
							>
								<SquarePlay size={16} aria-hidden="true" />
								動画を変える
							</button>
						)}
						{song.storeUrl && (
							<a role="menuitem" href={song.storeUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
								<Music size={16} aria-hidden="true" />
								Apple Music で聴く
							</a>
						)}
						<button type="button" role="menuitem" onClick={send}>
							<ShareIcon size={16} aria-hidden="true" />
							{copied ? "リンクをコピーしました" : "曲を送る"}
						</button>
					</div>
				</>
			)}
		</div>
	);
};

// 曲の詳しい情報（動画と切り抜き）が届くまで、手元にある曲名・ジャケット・長さで先に組んでおく
const SongPreview = ({ song }: { song: Song }) => {
	const wide = useWide();
	return (
		<div className="song-page sg" aria-busy="true">
			<div className="sg-main">
				<SongHead song={song} />
				<div className="sg-video">
					<div className="video">
						<div className="poster">
							{song.artworkUrl && <img src={song.artworkUrl} alt="" />}
							<span>動画を読み込み中…</span>
						</div>
					</div>
				</div>
				{wide && (
					<section className="sg-clips-card">
						<h2 className="sg-clips-title">この曲の切り抜き</h2>
						<p className="muted">読み込み中…</p>
					</section>
				)}
			</div>
			<section className="sg-panel">
				<div className="sg-stage-wrap">
					<div className="trim-dial">
						<Dial size={dialSize(wide, 1)} len={songLength(song)} start={-1} end={-1} art={song.artworkUrl} now={0} playing={false} />
					</div>
				</div>
			</section>
		</div>
	);
};

const SongPage = () => {
	const { id = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const sharedStart = Number(params.get("t"));
	const sharedEnd = Number(params.get("e"));
	const startAt = Number.isFinite(sharedStart) && sharedStart > 0 ? Math.floor(sharedStart) : undefined;
	const wide = useWide();

	const [loaded, setLoaded] = useState<{ id: string; detail: SongDetail | null; error: string | null }>(() => ({ id, detail: cachedDetail(id), error: null }));
	const player = useRef<PlayerHandle>(null);
	const agreed = useAgreed("all");
	const [now, setNow] = useState(startAt ?? 0);
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	const [broken, setBroken] = useState(false);
	const [picked, setPicked] = useState<string | null>(params.get("v"));
	const [choosing, setChoosing] = useState(false);
	const [holdFrom, setHoldFrom] = useState<number | null>(null);
	const [draft, setDraft] = useState<Range | null>(null);
	const [loop, setLoop] = useState<Range | null>(() =>
		startAt !== undefined && Number.isFinite(sharedEnd) && sharedEnd > startAt ? { start: startAt, end: Math.ceil(sharedEnd) } : null,
	);
	const [posting, setPosting] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [posted, setPosted] = useState<Posted | null>(null);
	const [note, setNote] = useState("");
	const [typed, setTyped] = useState("");
	const [filter, setFilter] = useState<Kind | "all">("all");
	const [clipsOpen, setClipsOpen] = useState(false);
	const myTokens = tokens.use();
	const blocked = blockedAuthors.use();
	const tapRef = useRef<() => void>(() => undefined);

	const location = useLocation();
	const navigate = useNavigate();
	const known = (location.state as { song?: Song } | null)?.song ?? seenSong(id);
	const search = location.search;

	// 前に開いた曲は手元の分をすぐ出し、裏で読み直して差し替える
	useEffect(() => {
		let on = true;
		fetchCached(detailKey(id), () => api.song(id, known))
			.then((detail) => {
				if (!on) return;
				if ("redirect" in detail) navigate(`/songs/${detail.redirect}${search}`, { replace: true });
				else setLoaded({ id, detail, error: null });
			})
			.catch((e: Error) => on && setLoaded({ id, detail: null, error: e.message }));
		return () => {
			on = false;
		};
	}, [id, known, navigate, search]);

	// 共有された区間（?t=）から開いたかも残す
	const fromLink = startAt !== undefined;
	useEffect(() => {
		track("song_open", { songId: id, detail: fromLink ? "link" : "" });
	}, [id, fromLink]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement | null;
			if (e.code !== "Space" || !t || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(t.tagName)) return;
			e.preventDefault();
			tapRef.current();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const detail = loaded.id === id ? (loaded.detail ?? (loaded.error ? null : cachedDetail(id))) : cachedDetail(id);
	const error = loaded.id === id ? loaded.error : null;
	const sorted = useMemo(() => visibleTo([...(detail?.moments ?? [])], blocked).sort((a, b) => a.seconds - b.seconds), [detail, blocked]);

	if (error) return <p className="error wrap">{error}</p>;
	if (!detail) return known?.id === id ? <SongPreview song={known} /> : <p className="muted wrap">読み込み中…</p>;

	const { song } = detail;
	const videos = detail.videos ?? [];
	const fallback = startAt !== undefined || videos.length <= 1 ? (song.youtubeId ?? videos[0]?.youtubeId ?? null) : null;
	const current = broken ? null : (picked ?? fallback);
	const currentVideo = videos.find((v) => v.youtubeId === current) ?? null;
	const duration = currentVideo?.seconds ?? songLength(song);
	const forVideo = current ? sorted.filter((m) => (m.youtubeId ?? song.youtubeId) === current) : sorted;
	const shown = filter === "all" ? forVideo : forVideo.filter((m) => m.kind === filter);
	const update = (next: SongDetail) => {
		keep(detailKey(id), next);
		setLoaded({ id, detail: next, error: null });
	};
	const currentTime = () => player.current?.currentTime() ?? now;

	const pickVideo = (video: Video) => {
		if (!videos.some((v) => v.youtubeId === video.youtubeId)) update({ ...detail, videos: [...videos, video] });
		setPicked(video.youtubeId);
		setChoosing(false);
		setBroken(false);
		setDraft(null);
		setPosted(null);
		setLoop(null);
		setHoldFrom(null);
		setParams(
			(p) => {
				p.set("v", video.youtubeId);
				p.delete("t");
				p.delete("e");
				return p;
			},
			{ replace: true },
		);
	};

	const listen = (range: Range) => {
		setLoop(range);
		player.current?.playFrom(range.start);
	};

	const pickRange = (range: Range) => {
		track("clip_mark", { songId: song.id });
		setDraft(range);
		setPosted(null);
		setFormError(null);
		listen(range);
	};

	const finishMark = (from: number, until: number) => {
		setHoldFrom(null);
		const start = from - REACTION_LEAD;
		const end = until - from < MIN_TAP_GAP ? start + TAP_LENGTH : until;
		pickRange(clampRange(start, end, duration));
	};

	const tapMark = () => {
		if (!current || draft || posted) return;
		if (holdFrom === null) {
			setLoop(null);
			setHoldFrom(currentTime());
			return;
		}
		finishMark(holdFrom, currentTime());
	};
	// oxlint-disable-next-line react/refs -- キー操作から最新の tapMark を呼ぶため。早期 return の後なので useEffect に入れられない
	tapRef.current = tapMark;

	const nudge = (edge: "start" | "end", delta: number) => {
		if (!draft) return;
		const next =
			edge === "start"
				? clampRange(Math.min(draft.start + delta, draft.end - 1), draft.end, duration)
				: clampRange(draft.start, Math.max(draft.end + delta, draft.start + 1), duration);
		setDraft(next);
		setLoop(next);
		preview(edge, next);
	};

	// 直した側がすぐ聴けるように流す（始まりなら頭から、終わりなら終わりの少し前から）
	const preview = (part: "start" | "end" | "move", range: Range) => {
		player.current?.playFrom(part === "end" ? Math.max(range.start, range.end - END_PREVIEW) : range.start);
	};

	const cancelMark = () => {
		setHoldFrom(null);
		setDraft(null);
		setLoop(null);
	};

	const post = async (kind: Kind) => {
		if (!draft || posting) return;
		setPosting(true);
		setFormError(null);
		try {
			const { moment, editToken } = await api.mark(song.id, { seconds: draft.start, endSeconds: draft.end, kind, youtubeId: current });
			tokens.set(moment.id, editToken);
			update({ ...detail, moments: [moment, ...detail.moments] });
			setPosted({ moment, token: editToken });
			track("clip_post", { songId: song.id, momentId: moment.id, detail: kind });
			setCopied(false);
			setDraft(null);
			setNote("");
		} catch (err) {
			setFormError((err as Error).message);
		} finally {
			setPosting(false);
		}
	};

	const saveNote = async (e: FormEvent) => {
		e.preventDefault();
		if (!posted) return;
		try {
			const { moment } = await api.edit(posted.moment.id, posted.token, note);
			update({ ...detail, moments: detail.moments.map((x) => (x.id === moment.id ? { ...x, ...moment } : x)) });
			setPosted({ ...posted, moment: { ...posted.moment, body: moment.body } });
			setNote("");
		} catch (err) {
			setFormError((err as Error).message);
		}
	};

	const share = async (m: Moment) => {
		const url = clipUrl(m.id);
		const text = shareText(song, m);
		if (navigator.share) {
			track("share", { momentId: m.id, detail: "native" });
			await navigator.share({ title: "cool", text, url }).catch(() => undefined);
			return;
		}
		track("share", { momentId: m.id, detail: "copy" });
		await navigator.clipboard.writeText(`${text}\n${url}`);
		setCopied(true);
	};

	const markTyped = (e: FormEvent) => {
		e.preventDefault();
		const at = parseClock(typed);
		if (at === null || at >= duration) {
			setFormError("2:14 のように打ってください");
			return;
		}
		setTyped("");
		pickRange(clampRange(at, at + TAP_LENGTH, duration));
	};

	const stopLoop = () => {
		setLoop(null);
		if (params.has("e")) {
			params.delete("e");
			setParams(params, { replace: true });
		}
	};

	const step = posted ? 4 : draft ? 3 : holdFrom !== null ? 2 : 1;
	const clip = draft ?? (posted ? { start: posted.moment.seconds, end: posted.moment.endSeconds } : loop);

	// 「ここから」を押したあとは、始まりより前には戻せない（終わりが始まりより前の区間を作らせない）
	// 区間は最長60秒なので、「ここから」から60秒より先へも進めない
	const markFloor = holdFrom !== null ? Math.max(0, holdFrom - REACTION_LEAD) : null;
	const markCeil = markFloor !== null ? Math.min(duration, markFloor + RANGE_MAX) : null;
	// 「ここから」から今までの区間。バーとレコードの両方に黄色で出す
	const marking = holdFrom !== null && markFloor !== null ? { start: markFloor, end: Math.max(holdFrom, now) } : null;
	const seek = (sec: number) => {
		// 上は境目の1秒手前まで（境目ちょうどだと、60秒で自動的に区間が決まってしまう）
		const to = markFloor !== null && markCeil !== null ? Math.min(markCeil - 1, Math.max(sec, markFloor + 1)) : sec;
		setNow(to);
		player.current?.playFrom(to);
	};
	const skip = (dir: -1 | 1) => seek(Math.min(duration, Math.max(0, Math.floor(currentTime()) + dir * SKIP)));

	const removeMoment = async (m: Moment) => {
		await api.remove(m.id, myTokens[m.id] ?? (posted?.moment.id === m.id ? posted.token : undefined));
		tokens.remove(m.id);
		if (posted?.moment.id === m.id) setPosted(null);
		update({ ...detail, moments: detail.moments.filter((x) => x.id !== m.id) });
	};

	// 種類を押し間違えたとき：投稿を消して、同じ区間の直しに戻る
	const undoPost = async () => {
		if (!posted) return;
		const range = { start: posted.moment.seconds, end: posted.moment.endSeconds };
		try {
			await removeMoment(posted.moment);
			setDraft(range);
			setLoop(range);
		} catch (err) {
			setFormError((err as Error).message);
		}
	};

	const changeVideo = () => setChoosing(true);
	const togglePlay = () => player.current?.toggle();
	const shownRange = clip ?? marking;
	const playLabel = playing ? "一時停止" : "再生";

	// ---- 部品 ----

	const timeMain = shownRange ? `${clock(shownRange.start)} – ${clock(shownRange.end)}` : clock(now);
	const timeSub = shownRange ? `${Math.round(shownRange.end - shownRange.start)}秒` : `/ ${clock(duration)}`;

	const dial = (
		<div className="trim-dial">
			<Dial
				size={dialSize(wide, step)}
				len={duration}
				start={shownRange?.start ?? -1}
				end={shownRange?.end ?? -1}
				// 聴いている段だけ、ほかの人の切り抜きを薄い青で出す（区間を作っている間は自分の区間が見づらくなるため出さない）
				others={step === 1 ? forVideo.map((m) => [m.seconds, m.endSeconds] as [number, number]) : []}
				art={song.artworkUrl}
				now={now}
				playing={playing}
				onSeek={seek}
				onRange={(r) => {
					setDraft(r);
					setLoop(r);
				}}
				editable={!!draft}
				seekable={markFloor !== null && markCeil !== null ? { min: markFloor + 1, max: markCeil - 1 } : null}
			/>
		</div>
	);

	// PC：円盤の左右に5秒（聴いている段と「ここから」のあと）、下に再生と時刻
	// スマホ：円盤を左に、右の列に時刻・秒数・5秒と再生（投稿したあとは再生だけ）
	const stage = wide ? (
		<div className="sg-stage">
			<div className="sg-dialrow">
				{step <= 2 && <SkipButton dir={-1} onClick={() => skip(-1)} />}
				{dial}
				{step <= 2 && <SkipButton dir={1} onClick={() => skip(1)} />}
			</div>
			<div className="sg-timerow">
				<button type="button" className="sg-play" aria-label={playLabel} onClick={togglePlay}>
					{playing ? <Pause size={14} /> : <Play size={14} />}
				</button>
				<span className="num sg-time">{timeMain}</span>
				<span className="num sg-time-sub">{timeSub}</span>
			</div>
		</div>
	) : (
		<div className="sg-stage">
			{dial}
			<div className="sg-side">
				<div className={`num sg-time ${shownRange ? "range" : ""}`}>{timeMain}</div>
				<div className="num sg-time-sub">{timeSub}</div>
				<div className="sg-btns">
					{step !== 4 && <SkipButton dir={-1} onClick={() => skip(-1)} />}
					<button type="button" className="sg-play" aria-label={playLabel} onClick={togglePlay}>
						{playing ? <Pause size={16} /> : <Play size={16} />}
					</button>
					{step !== 4 && <SkipButton dir={1} onClick={() => skip(1)} />}
				</div>
			</div>
		</div>
	);

	const controls = (
		<>
			{/* 投稿したあとは、パネルを投稿の中身だけにして1画面に収める（見本どおり） */}
			{step !== 4 && <Steps step={step} />}
			{step !== 4 && (
				<Scrubber
					duration={duration}
					now={now}
					playing={playing}
					// 区間を作っている間は、ほかの人の切り抜きを出さない（自分の区間が見づらくなるため）
					marks={step === 1 ? forVideo.map((m) => [m.seconds, m.endSeconds] as [number, number]) : []}
					range={marking ?? clip}
					editable={!!draft}
					floor={markFloor}
					ceil={markCeil}
					onSeek={seek}
					onRange={(r) => {
						setDraft(r);
						setLoop(r);
					}}
					onCommit={preview}
				/>
			)}

			{step === 1 && loop && (
				<div className="sg-looping">
					<span className="num">
						{clock(loop.start)}–{clock(loop.end)} をくり返し中
					</span>
					<button type="button" className="btn small white" onClick={stopLoop}>
						続きも聴く
					</button>
				</div>
			)}

			{step <= 2 && (
				<>
					<button
						type="button"
						className={`btn block sg-tap ${step === 2 ? "yellow" : "dark"} ${playing || holdFrom !== null ? "pulse" : ""}`}
						onClick={() => (!playing && holdFrom === null ? togglePlay() : tapMark())}
					>
						<Scissors size={18} aria-hidden="true" />
						{step === 2 ? "ここまで" : playing ? "ここから" : "再生して始める"}
					</button>
					{step === 2 ? (
						<button type="button" className="text-btn sg-center" onClick={cancelMark}>
							始まりからやり直す
						</button>
					) : (
						<form className="sg-typed" onSubmit={markTyped}>
							<Clock size={16} aria-hidden="true" />
							<input
								className="num"
								inputMode="numeric"
								placeholder="時間で選ぶ（2:14）"
								value={typed}
								onChange={(e) => setTyped(e.target.value)}
								aria-label="時間"
							/>
							{typed && (
								<button type="submit" className="btn small dark">
									決める
								</button>
							)}
						</form>
					)}
				</>
			)}

			{draft && (
				<>
					<div className="nudges">
						{(["start", "end"] as const).map((edge) => {
							const name = edge === "start" ? "始まり" : "終わり";
							const len = draft.end - draft.start;
							// それ以上動かせない向きのボタンは押せなくする
							const canDown = edge === "start" ? draft.start > 0 && len < RANGE_MAX : len > 1;
							const canUp = edge === "start" ? len > 1 : draft.end < duration && len < RANGE_MAX;
							return (
								<div key={edge} className="nudge" role="group" aria-label={name}>
									<span className="nudge-label">{name}</span>
									<button type="button" className="icon-btn" aria-label={`${name} −1秒`} disabled={!canDown} onClick={() => nudge(edge, -1)}>
										<Minus size={14} aria-hidden="true" />
									</button>
									<span className="num nudge-time">{clock(draft[edge])}</span>
									<button type="button" className="icon-btn" aria-label={`${name} +1秒`} disabled={!canUp} onClick={() => nudge(edge, 1)}>
										<Plus size={14} aria-hidden="true" />
									</button>
								</div>
							);
						})}
					</div>
					<Consent />
					<div className="kinds">
						{KIND_ROWS.map((row) => (
							<div key={row.label} className={`kind-grid cols-${row.ids.length}`} role="group" aria-label={row.label}>
								{row.ids.map((id) => (
									<button key={id} type="button" className="btn kind-btn" disabled={posting || !agreed} onClick={() => post(id)}>
										{kindOf(id).label}
									</button>
								))}
							</div>
						))}
					</div>
					<div className="sg-foot">
						<span>種類を押すと投稿</span>
						<button type="button" className="text-btn" onClick={cancelMark}>
							やめる
						</button>
					</div>
				</>
			)}

			{posted && (
				<form className="sg-posted" onSubmit={saveNote}>
					<div className="posted-head" role="status">
						<span className="posted-check">
							<Check size={16} />
						</span>
						<div style={{ minWidth: 0 }}>
							<p className="posted-title">投稿しました</p>
							<p className="posted-sub">
								{kindOf(posted.moment.kind).label}・
								<span className="num">
									{clock(posted.moment.seconds)}–{clock(posted.moment.endSeconds)}
								</span>{" "}
								がフィードに出ます
							</p>
						</div>
					</div>
					{posted.moment.body ? (
						<p className="sg-note-done">{posted.moment.body}</p>
					) : (
						<div className="sg-note">
							<input className="input" maxLength={200} placeholder="一言（なくてもいい）" value={note} onChange={(e) => setNote(e.target.value)} />
							<button type="submit" className="text-btn" disabled={note.trim().length === 0}>
								足す
							</button>
						</div>
					)}
					<div className="posted-actions">
						<button type="button" className="btn dark" onClick={() => share(posted.moment)}>
							<Share />
							共有する
						</button>
						<Link to="/" className="btn pale">
							<NavIcon d={NAV_ICONS.feed} size={18} />
							フィードで見る
						</Link>
					</div>
					{copied && (
						<p className="sub small" role="status" style={{ margin: 0, textAlign: "center" }}>
							リンクをコピーしました
						</p>
					)}
					<LoginNudge />
					<div className="sg-foot">
						<button type="button" className="text-btn" onClick={undoPost}>
							取り消して直す
						</button>
						<button type="button" className="text-btn sg-link" onClick={() => setPosted(null)}>
							この曲でもう1つ
						</button>
					</div>
				</form>
			)}
			{formError && <p className="error">{formError}</p>}
		</>
	);

	const clipList = (onListen?: () => void) => (
		<>
			<div className="sg-clips-head">
				<h2 className="sg-clips-title">
					{current && videos.length > 1 ? "この動画の切り抜き" : "この曲の切り抜き"} <span className="num">{forVideo.length}</span>
				</h2>
				<label className="sg-filter">
					<select aria-label="種類で絞る" value={filter} onChange={(e) => setFilter(e.target.value as Kind | "all")}>
						<option value="all">すべて</option>
						{KINDS.map((k) => (
							<option key={k.id} value={k.id}>
								{k.label}
							</option>
						))}
					</select>
					<Chevron size={12} />
				</label>
			</div>
			{shown.length === 0 ? (
				<div className="empty">
					<EmptyArt size={88} />
					<p className="muted">まだ切り抜かれていません。</p>
				</div>
			) : (
				<ul className="sg-clips">
					{shown.map((m) => {
						const mine = myTokens[m.id] !== undefined || (detail.ownIds ?? []).includes(m.id);
						return (
							<li key={m.id}>
								<button
									type="button"
									className="sg-clip-play"
									aria-label={`${clock(m.seconds)}から再生`}
									onClick={() => {
										listen({ start: m.seconds, end: m.endSeconds });
										onListen?.();
									}}
								>
									<Play size={12} />
								</button>
								<div className="sg-clip-main">
									<div className="sg-clip-line">
										<span className="num sg-clip-time">
											{clock(m.seconds)}–{clock(m.endSeconds)}
										</span>
										<span className="sg-chip">{kindOf(m.kind).label}</span>
										{m.body && <span className="sg-clip-body">{m.body}</span>}
									</div>
									<div className="meta">
										<span>{timeAgo(m.createdAt)}</span>
										{mine && <span>自分の切り抜き</span>}
									</div>
								</div>
								<MomentMenu moment={m} song={song} mine={mine} onDelete={mine ? () => removeMoment(m) : undefined} />
								{/* リアクションは iOS と同じく、この曲の切り抜きの一覧でも付けられる（自分の切り抜きには付けない） */}
								<div className="sg-clip-rx">
									<ReactionBar momentId={m.id} counts={m.reactions} disabled={mine} />
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</>
	);

	const video = current ? (
		<div className="sg-video boom">
			<div
				className="video tappable"
				onClick={(e) => {
					if (!(e.target as HTMLElement).closest("button")) togglePlay();
				}}
			>
				<YouTubePlayer
					ref={player}
					key={current}
					videoId={current}
					startAt={loop?.start ?? startAt}
					loop={loop}
					onTick={(t, p) => {
						setNow(t);
						setPlaying(p);
						if (holdFrom !== null && t - holdFrom >= RANGE_MAX - REACTION_LEAD) finishMark(holdFrom, t);
					}}
					onMuted={setMuted}
					onUnplayable={() => setBroken(true)}
				/>
				{muted && (
					<button type="button" className="btn white unmute" onClick={() => player.current?.unmute()}>
						タップで音を出す
					</button>
				)}
			</div>
		</div>
	) : (
		<VideoPicker songId={song.id} videos={videos} current={picked} onPick={pickVideo} />
	);

	// 動画を変える：PC は真ん中のダイアログ、スマホは下からのシート。流している動画はそのまま
	const videoSheet = (
		<Sheet open={choosing} onClose={() => setChoosing(false)} label="切り抜く動画" className="vp-sheet">
			<VideoPicker songId={song.id} videos={videos} current={current} onPick={pickVideo} mode="change" />
		</Sheet>
	);

	if (wide) {
		return (
			<div className="song-page sg">
				<div className="sg-main">
					<SongHead song={song}>
						{current && song.storeUrl && (
							<a className="sg-pill link" href={song.storeUrl} target="_blank" rel="noopener noreferrer">
								Apple Music で聴く
							</a>
						)}
						{current && (
							<button type="button" className="sg-pill" onClick={changeVideo}>
								<SquarePlay size={14} aria-hidden="true" />
								動画を変える
							</button>
						)}
					</SongHead>
					{video}
					{current && <section className="sg-clips-card boom">{clipList()}</section>}
				</div>
				<section className="sg-panel" aria-label="切り抜く">
					{current ? (
						<>
							<div className="sg-stage-wrap">{stage}</div>
							{controls}
							<p className="sg-space">スペースキーでも「ここから」「ここまで」</p>
						</>
					) : (
						<div className="sg-stage-wrap">
							<div className="sg-waiting">
								<Dial size={200} len={duration} start={-1} end={-1} art={song.artworkUrl} playing={false} />
								<p>動画を選ぶと、ここで切り抜けます</p>
							</div>
						</div>
					)}
				</section>
				{videoSheet}
			</div>
		);
	}

	return (
		<div className="song-page sg">
			<SongHead song={song}>
				<button type="button" className="sg-pill" onClick={() => setClipsOpen(true)} aria-label={`この曲の切り抜き ${forVideo.length}件`}>
					<List size={14} aria-hidden="true" />
					切り抜き <span className="num">{forVideo.length}</span>
				</button>
				<SongMore song={song} onChangeVideo={current ? changeVideo : undefined} />
			</SongHead>
			<div className={`sg-middle ${current ? "" : "picking"}`}>
				{video}
				{current && stage}
			</div>
			{current && (
				<section className="sg-panel" aria-label="切り抜く">
					<span className="sg-grip" aria-hidden="true" />
					{controls}
				</section>
			)}
			<Sheet open={clipsOpen} onClose={() => setClipsOpen(false)} label="この曲の切り抜き" className="sg-clips-sheet">
				{clipList(() => setClipsOpen(false))}
			</Sheet>
			{videoSheet}
		</div>
	);
};

export default SongPage;
