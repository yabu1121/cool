import { List, RotateCcw, RotateCw, Scissors, SquarePlay } from "lucide-react";
import { siLine } from "simple-icons";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import {
	api,
	clock,
	friendText,
	KINDS,
	kindOf,
	lineShareUrl,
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
import Brand from "../ui/Brand";
import { LEN_MAX, LEN_MIN, placeRange, rangeFrom, resizeRange } from "../ui/clipRange";
import Dial from "../ui/Dial";
import { cutGuideSeen, markCutGuideSeen } from "../ui/guideStore";
import { Check, Chevron, NavIcon, Pause, Play } from "../ui/Icons";
import { NAV_ICONS } from "../ui/navIcons";
import MomentMenu from "../ui/MomentMenu";
import RangeProgress from "../ui/RangeProgress";
import ReactionBar from "../ui/ReactionBar";
import VideoPicker from "../ui/VideoPicker";
import { useReplying } from "../reply";
import SendSheet from "../ui/SendSheet";
import { track } from "../track";
import LoadFailed from "../ui/LoadFailed";
import LoginNudge from "../ui/LoginNudge";
import Consent from "../ui/Consent";
import { useAgreed } from "../ui/agreements";
import Sheet from "../ui/Sheet";
import SkyStrip from "../ui/SkyStrip";
import { SongHead, SongMore } from "../ui/SongHead";
import { blockedAuthors, visibleTo } from "../ui/store";
import { tokens } from "../ui/tokens";
import { useWide } from "../ui/useWide";
import EmptyArt from "../ui/EmptyArt";
import { UnmuteButton } from "../ui/UnmuteButton";

const SKIP = 5;
const LEN_STEP = 5;
const LEN_DEFAULT = 15;
// 終わりだけを直したら、終わりの何秒前から流して確かめるか
const END_PREVIEW = 3;
// 種類は最初から「声」にしておき、変えたい人だけが選び直す
const KIND_DEFAULT: Kind = "vocal";
const KIND_ORDER: Kind[] = ["vocal", "lyrics", "guitar", "bass", "drums", "intro", "riff"];

type Posted = { moment: Moment; token: string };

// フィードの届いた切り抜きも同じ置き場を使う
const detailKey = (id: string) => `song:${id}`;
const cachedDetail = (id: string) => {
	const c = peek<SongDetail | { redirect: string }>(detailKey(id));
	return c && !("redirect" in c) ? c : null;
};

const dialSize = (wide: boolean) => (wide ? 216 : 148);

// 5秒ボタン。聴いているときは再生位置を、選んだあとは区間を動かす。Lucide の回る矢印の下に小さく「5」
const SkipButton = ({ dir, label, onClick }: { dir: -1 | 1; label: string; onClick: () => void }) => (
	<button type="button" className="sg-skip" aria-label={label} onClick={onClick}>
		{dir < 0 ? <RotateCcw size={18} aria-hidden="true" /> : <RotateCw size={18} aria-hidden="true" />}
		<span className="num">{SKIP}</span>
	</button>
);

// 曲の詳しい情報（動画と切り抜き）が届くまで、手元にある曲名・ジャケット・長さで先に組んでおく
const SongPreview = ({ song }: { song: Song }) => {
	const wide = useWide();
	return (
		<div className="song-page sg" aria-busy="true">
			<div className="sg-main">
				<SongHead song={song} back={`/songs/${song.id}`} />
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
						<Dial size={dialSize(wide)} len={songLength(song)} start={-1} end={-1} art={song.artworkUrl} now={0} playing={false} />
					</div>
				</div>
			</section>
		</div>
	);
};

// 切り抜く画面（/songs/:id/cut）。曲を聴く画面は SongListenPage
const SongPage = () => {
	const { id = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const sharedStart = Number(params.get("t"));
	const sharedEnd = Number(params.get("e"));
	const startAt = Number.isFinite(sharedStart) && sharedStart > 0 ? Math.floor(sharedStart) : undefined;
	const wide = useWide();

	const [loaded, setLoaded] = useState<{ id: string; detail: SongDetail | null; error: string | null }>(() => ({ id, detail: cachedDetail(id), error: null }));
	const [tries, setTries] = useState(0);
	const player = useRef<PlayerHandle>(null);
	const agreed = useAgreed("all");
	// 前に同意した人には出さない。ここで同意した人には、押したとたんに消えないよう出したままにする
	const [askConsent] = useState(!agreed);
	const [now, setNow] = useState(startAt ?? 0);
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	const [broken, setBroken] = useState(false);
	const [picked, setPicked] = useState<string | null>(params.get("v"));
	const [choosing, setChoosing] = useState(false);
	// 一度でも流れたか。自動再生が止められた端末では、最初の1回だけ「再生して始める」になる
	const [started, setStarted] = useState(false);
	const [len, setLen] = useState(LEN_DEFAULT);
	const [kind, setKind] = useState<Kind>(KIND_DEFAULT);
	const [draft, setDraft] = useState<Range | null>(null);
	const [loop, setLoop] = useState<Range | null>(() =>
		startAt !== undefined && Number.isFinite(sharedEnd) && sharedEnd > startAt ? { start: startAt, end: Math.ceil(sharedEnd) } : null,
	);
	const [posting, setPosting] = useState(false);
	const replying = useReplying();
	const [sendOpen, setSendOpen] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [posted, setPosted] = useState<Posted | null>(null);
	const [note, setNote] = useState("");
	const [filter, setFilter] = useState<Kind | "all">("all");
	const [clipsOpen, setClipsOpen] = useState(false);
	const myTokens = tokens.use();
	const blocked = blockedAuthors.use();
	// 初めて切り抜く人への案内の途中か。選んだあと、長さを直したか
	const [touring, setTouring] = useState(() => !cutGuideSeen());
	const [adjusted, setAdjusted] = useState(false);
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
				if ("redirect" in detail) navigate(`/songs/${detail.redirect}/cut${search}`, { replace: true });
				else setLoaded({ id, detail, error: null });
			})
			// 裏での読み直しに失敗しても、出ている画面（選んだ区間）は消さない
			.catch((e: Error) => on && setLoaded((p) => ({ id, detail: (p.id === id ? p.detail : null) ?? cachedDetail(id), error: e.message })));
		return () => {
			on = false;
		};
	}, [id, known, navigate, search, tries]);

	// 聴く画面（/songs/:id）と分けて数えられるように残す
	useEffect(() => {
		track("song_open", { songId: id, detail: "cut" });
	}, [id]);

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

	if (error && !detail) return <LoadFailed message={error} onRetry={() => setTries((n) => n + 1)} />;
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
		setStarted(false);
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

	const tapNow = () => {
		if (!current || draft || posted) return;
		if (!started) {
			player.current?.toggle();
			return;
		}
		const range = rangeFrom(currentTime(), len, duration);
		track("clip_mark", { songId: song.id });
		if (touring) track("guide", { detail: "mark" });
		setDraft(range);
		setFormError(null);
		// 流れているなら止めずにそのまま続ける。押したところが始まりなので、戻す必要がない
		if (playing) setLoop(range);
		else listen(range);
	};
	// oxlint-disable-next-line react/refs -- キー操作から最新の tapNow を呼ぶため。早期 return の後なので useEffect に入れられない
	tapRef.current = tapNow;

	const changeRange = (range: Range) => {
		setDraft(range);
		setLoop(range);
		setLen(range.end - range.start);
	};

	// 時刻の表示を合わせて、そこから流す
	const playAt = (seconds: number) => {
		setNow(seconds);
		player.current?.playFrom(seconds);
	};

	// 切り抜きの始まりから流す
	const playFromClipStart = (range: Range) => {
		playAt(range.start);
	};

	// 切り抜きの終わりの少し前から流す（くり返しで頭へ戻るところまで聴けるように）
	const playNearClipEnd = (range: Range) => {
		playAt(Math.max(range.start, range.end - END_PREVIEW));
	};

	// 直したところをすぐ聴けるように流す（終わりだけを直したら終わりの少し前から、それ以外は頭から）
	const commitRange = (range: Range) => {
		setAdjusted(true);
		const onlyEnd = loop !== null && range.start === loop.start && range.end !== loop.end;
		changeRange(range);
		if (onlyEnd) playNearClipEnd(range);
		else playFromClipStart(range);
	};

	const shiftRange = (delta: number) => {
		if (draft) commitRange(placeRange(draft.start + delta, draft.end - draft.start, duration));
	};

	// 始まりは動かさず、終わりだけを伸び縮みさせる
	const stretch = (delta: number) => {
		if (!draft) return;
		setAdjusted(true);
		const range = resizeRange(draft, Math.max(LEN_MIN, draft.end - draft.start + delta), duration);
		changeRange(range);
		playNearClipEnd(range);
	};

	// 選ぶのをやめて、選んでいたところの続きから聴く
	const listenOn = () => {
		if (!draft) return;
		const to = draft.end;
		setDraft(null);
		setAdjusted(false);
		setLoop(null);
		setFormError(null);
		playAt(to);
	};

	const post = async () => {
		if (!draft || posting) return;
		setPosting(true);
		setFormError(null);
		try {
			const { moment, editToken } = await api.mark(song.id, { seconds: draft.start, endSeconds: draft.end, kind, youtubeId: current });
			tokens.set(moment.id, editToken);
			update({ ...detail, moments: [moment, ...detail.moments] });
			setPosted({ moment, token: editToken });
			track("clip_post", { songId: song.id, momentId: moment.id, detail: kind });
			if (touring) {
				markCutGuideSeen();
				setTouring(false);
				track("guide", { detail: "post" });
			}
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

	const stopLoop = () => {
		setLoop(null);
		if (params.has("e")) {
			params.delete("e");
			setParams(params, { replace: true });
		}
	};

	const clip = draft ?? (posted ? { start: posted.moment.seconds, end: posted.moment.endSeconds } : loop);

	const seek = (sec: number) => {
		// くり返している区間の外へ動かしたら、くり返しをやめて曲を通しで流す
		if (loop && (sec < loop.start || sec >= loop.end)) stopLoop();
		playAt(sec);
	};
	const skip = (dir: -1 | 1) => {
		if (draft) shiftRange(dir * SKIP);
		else seek(Math.min(duration, Math.max(0, Math.floor(currentTime()) + dir * SKIP)));
	};

	const removeMoment = async (m: Moment) => {
		await api.remove(m.id, myTokens[m.id] ?? (posted?.moment.id === m.id ? posted.token : undefined));
		tokens.remove(m.id);
		if (posted?.moment.id === m.id) setPosted(null);
		update({ ...detail, moments: detail.moments.filter((x) => x.id !== m.id) });
	};

	// 種類や場所を間違えたとき：投稿を消して、同じ区間の直しに戻る
	const undoPost = async () => {
		if (!posted) return;
		const range = { start: posted.moment.seconds, end: posted.moment.endSeconds };
		try {
			await removeMoment(posted.moment);
			changeRange(range);
		} catch (err) {
			setFormError((err as Error).message);
		}
	};

	const clipAgain = () => {
		setPosted(null);
		setLoop(null);
		setKind(KIND_DEFAULT);
	};

	const changeVideo = () => setChoosing(true);
	const togglePlay = () => player.current?.toggle();
	const playLabel = playing ? "一時停止" : "再生";

	// 初めて切り抜く人への案内：今のとこ！ → 長さを直せる → 切り抜いてフィードに出す
	const step = !touring || posted ? null : !draft ? "mark" : adjusted || agreed ? "post" : "length";
	const ring = (on: boolean) => (on ? "tour-ring" : "");

	// ---- 部品 ----

	const timeMain = clip ? `${clock(clip.start)} – ${clock(clip.end)}` : clock(now);
	const timeSub = clip ? `${Math.round(clip.end - clip.start)}秒` : `/ ${clock(duration)}`;

	const dial = (
		<div className="trim-dial">
			<Dial
				size={dialSize(wide)}
				len={duration}
				start={clip?.start ?? -1}
				end={clip?.end ?? -1}
				// 聴いている間だけ、ほかの人の切り抜きを薄い青で出す（選んだあとは自分の区間が見づらくなるため出さない）
				others={draft || posted ? [] : forVideo.map((m) => [m.seconds, m.endSeconds] as [number, number])}
				art={song.artworkUrl}
				now={now}
				playing={playing}
				onSeek={posted ? undefined : (t) => (draft ? commitRange(placeRange(t, draft.end - draft.start, duration)) : seek(t))}
				onRange={changeRange}
				onEndSet={() => draft && playNearClipEnd(draft)}
				editable={!!draft}
			/>
		</div>
	);

	const skipButton = (dir: -1 | 1) => {
		if (posted) return null;
		const label = draft ? (dir < 0 ? "5秒前にずらす" : "5秒後ろにずらす") : dir < 0 ? "5秒戻る" : "5秒進む";
		return <SkipButton dir={dir} label={label} onClick={() => skip(dir)} />;
	};
	const playButton = (size: number) => (
		<button type="button" className="sg-play" aria-label={playLabel} onClick={togglePlay}>
			{playing ? <Pause size={size} /> : <Play size={size} />}
		</button>
	);

	// PC：円盤の左右に5秒、下に再生と時刻。スマホ：円盤を左に、右の列に時刻・秒数・5秒と再生
	const stage = wide ? (
		<div className="sg-stage">
			<div className="sg-dialrow">
				{skipButton(-1)}
				{dial}
				{skipButton(1)}
			</div>
			<div className="sg-timerow">
				{playButton(14)}
				<span className="num sg-time">{timeMain}</span>
				<span className="num sg-time-sub">{timeSub}</span>
			</div>
		</div>
	) : (
		<div className={`sg-stage ${posted ? "done" : ""}`}>
			{dial}
			<div className="sg-side">
				<div className={`num sg-time ${clip ? "range" : ""}`}>{timeMain}</div>
				<div className="num sg-time-sub">{timeSub}</div>
				<div className="sg-btns">
					{skipButton(-1)}
					{playButton(16)}
					{skipButton(1)}
				</div>
			</div>
		</div>
	);

	const strip = (
		<SkyStrip
			duration={duration}
			now={now}
			playing={playing}
			clips={forVideo}
			range={draft}
			len={len}
			onSeek={seek}
			onRange={(r) => {
				setDraft(r);
				setLen(r.end - r.start);
			}}
			onCommit={commitRange}
		/>
	);

	const listening = (
		<>
			{strip}
			{loop && (
				<div className="sg-looping">
					<span className="num">
						{clock(loop.start)}–{clock(loop.end)} をくり返し中
					</span>
					<button type="button" className="btn small white" onClick={stopLoop}>
						続きも聴く
					</button>
				</div>
			)}
			<button type="button" className={`btn block dark sg-tap ${ring(step === "mark")}`} onClick={tapNow}>
				{started ? "今のとこ！" : "再生して始める"}
			</button>
			{step === "mark" ? (
				<p className="sg-hint tour-hint">聴きながら、いいところで押してみる</p>
			) : (
				<p className="sg-hint">
					いいところで押すと、そこから<span className="num">{len}</span>秒が選ばれます
				</p>
			)}
		</>
	);

	const picking = draft && (
		<>
			{strip}
			<div className={`sg-len ${ring(step === "length")}`} role="group" aria-label="長さを変える">
				<button type="button" aria-label="5秒短くする" disabled={draft.end - draft.start <= LEN_MIN} onClick={() => stretch(-LEN_STEP)}>
					−5秒
				</button>
				<output className="num">{draft.end - draft.start}秒</output>
				<button
					type="button"
					className="add"
					aria-label="5秒長くする"
					disabled={draft.end - draft.start >= LEN_MAX || draft.end >= Math.floor(duration)}
					onClick={() => stretch(LEN_STEP)}
				>
					+5秒
				</button>
			</div>
			<div className="sg-kindrow">
				<label className="sg-kind">
					種類
					<span>
						<select aria-label="種類" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
							{KIND_ORDER.map((k) => (
								<option key={k} value={k}>
									{kindOf(k).label}
								</option>
							))}
						</select>
						<Chevron size={14} />
					</span>
				</label>
				{step === "length" && (
					<span className="tour-label" role="status">
						長さを直せる
					</span>
				)}
				<button type="button" className="text-btn" onClick={listenOn}>
					聴き直す
				</button>
			</div>
			{askConsent && <Consent />}
			<button type="button" className={`btn block yellow sg-tap ${ring(step === "post")}`} disabled={posting || !agreed} onClick={post}>
				<Scissors size={20} aria-hidden="true" />
				{step === "post" ? "切り抜いてフィードに出す" : "切り抜く"}
			</button>
		</>
	);

	const done = posted && (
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
			{replying ? (
				<>
					<a
						className="btn send-line block sg-tap"
						href={lineShareUrl(posted.moment.id, friendText(song, posted.moment), wide)}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() => track("share", { momentId: posted.moment.id, detail: "line" })}
					>
						<Brand path={siLine.path} size={22} />
						LINE でお返しする
					</a>
					<div className="posted-actions">
						<button type="button" className="btn pale" onClick={() => setSendOpen(true)}>
							ほかの送り方
						</button>
						<Link to="/" className="btn pale">
							フィードで見る
						</Link>
					</div>
				</>
			) : (
				<>
					<Link to="/" className="btn yellow block sg-tap">
						<NavIcon d={NAV_ICONS.feed} size={20} />
						フィードで見る
					</Link>
					<div className="posted-actions">
						<Link to="/post" className="btn pale">
							別の曲を切り抜く
						</Link>
						<a
							className="btn pale"
							href={lineShareUrl(posted.moment.id, friendText(song, posted.moment), wide)}
							target="_blank"
							rel="noopener noreferrer"
							onClick={() => track("share", { momentId: posted.moment.id, detail: "line" })}
						>
							<Brand path={siLine.path} size={18} />
							LINE で送る
						</a>
					</div>
				</>
			)}
			{posted.moment.body ? (
				<p className="sg-note-done">{posted.moment.body}</p>
			) : (
				<div className="sg-note">
					<input
						className="input"
						maxLength={200}
						aria-label="一言"
						placeholder="一言（なくてもいい）"
						value={note}
						onChange={(e) => setNote(e.target.value)}
					/>
					<button type="submit" className="text-btn" disabled={note.trim().length === 0}>
						足す
					</button>
				</div>
			)}
			<LoginNudge />
			<div className="sg-foot">
				<button type="button" className="text-btn" onClick={undoPost}>
					取り消して直す
				</button>
				<button type="button" className="text-btn" onClick={clipAgain}>
					この曲でもう1つ
				</button>
			</div>
		</form>
	);

	const controls = (
		<>
			{done || picking || listening}
			{posted && sendOpen && <SendSheet moment={posted.moment} song={song} onClose={() => setSendOpen(false)} />}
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
								{/* リアクションは iOS と同じく、この曲の切り抜きの一覧でも付けられる（自分の切り抜きにも） */}
								<div className="sg-clip-rx">
									<ReactionBar momentId={m.id} counts={m.reactions} />
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</>
	);

	// 曲全体のバー：離れたところへ一気に飛ぶ。選んだあとは場所が決まっているので出さない
	const songBar = current && !draft && !posted && (
		<div className="sg-songbar">
			<RangeProgress start={0} end={Math.floor(duration)} now={now} onSeek={seek} label="曲全体の再生位置" />
		</div>
	);

	const video = current ? (
		<div className="sg-video boom">
			<div className="video tappable" onClick={togglePlay}>
				<YouTubePlayer
					ref={player}
					key={current}
					videoId={current}
					startAt={loop?.start ?? startAt}
					loop={loop}
					onTick={(t, p) => {
						setNow(t);
						setPlaying(p);
						if (p) setStarted(true);
					}}
					onMuted={setMuted}
					onUnplayable={() => setBroken(true)}
				/>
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
					<SongHead song={song} back={`/songs/${song.id}`}>
						{current && muted && <UnmuteButton onUnmute={() => player.current?.unmute()} />}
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
					{songBar}
					{current && <section className="sg-clips-card boom">{clipList()}</section>}
				</div>
				<section className="sg-panel" aria-label="切り抜く">
					{current ? (
						<>
							<div className="sg-stage-wrap">{stage}</div>
							{controls}
							{!posted && !draft && <p className="sg-space">スペースキーでも「今のとこ！」</p>}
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
			<SongHead song={song} back={`/songs/${song.id}`}>
				{current && muted && <UnmuteButton onUnmute={() => player.current?.unmute()} />}
				<button type="button" className="sg-pill" onClick={() => setClipsOpen(true)} aria-label={`この曲の切り抜き ${forVideo.length}件`}>
					<List size={14} aria-hidden="true" />
					切り抜き <span className="num">{forVideo.length}</span>
				</button>
				<SongMore song={song} onChangeVideo={current ? changeVideo : undefined} />
			</SongHead>
			<div className={`sg-middle ${current ? "" : "picking"}`}>
				{video}
				{songBar}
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
