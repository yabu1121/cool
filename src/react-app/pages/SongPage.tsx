import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
import { Back, Check, NavIcon, Pause, Play, Share } from "../ui/Icons";
import { NAV_ICONS } from "../ui/navIcons";
import MomentMenu from "../ui/MomentMenu";
import ReactionBar from "../ui/ReactionBar";
import VideoPicker from "../ui/VideoPicker";
import { track } from "../track";
import LoginNudge from "../ui/LoginNudge";
import Consent from "../ui/Consent";
import { useAgreed } from "../ui/agreements";
import Scrubber from "../ui/Scrubber";
import { blockedAuthors, visibleTo } from "../ui/store";
import { tokens } from "../ui/tokens";
import EmptyArt from "../ui/EmptyArt";

const REACTION_LEAD = 1;
const TAP_LENGTH = 10;
const MIN_TAP_GAP = 2;
const RANGE_MAX = 60;
// 終わりを直したら、終わりの何秒前から流して確かめるか
const END_PREVIEW = 3;
// 種類は「楽器」と「歌と曲」の2行に分けて、行ごとに同じ幅で並べる
const KIND_ROWS: { label: string; ids: Kind[] }[] = [
	{ label: "楽器", ids: ["guitar", "bass", "drums", "riff"] },
	{ label: "歌と曲", ids: ["vocal", "lyrics", "intro"] },
];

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

// 曲の詳しい情報（動画と切り抜き）が届くまで、手元にある曲名・ジャケット・長さで先に組んでおく
const SongPreview = ({ song }: { song: Song }) => (
	<div className="wrap song-page" aria-busy="true">
		<div className="page-head">
			<Link to="/" className="icon-btn" aria-label="戻る">
				<Back />
			</Link>
			{song.storeUrl && (
				<a className="btn white small" href={song.storeUrl} target="_blank" rel="noopener noreferrer">
					Apple Music で聴く
				</a>
			)}
		</div>
		<div className="song-grid">
			<div className="stack">
				<div className="card" style={{ padding: 8 }}>
					<div className="video">
						<div className="poster">
							{song.artworkUrl && <img src={song.artworkUrl} alt="" />}
							<span>動画を読み込み中…</span>
						</div>
					</div>
				</div>
				<section className="card trim">
					<div className="trim-dial">
						<Dial size={230} len={songLength(song)} start={-1} end={-1} art={song.artworkUrl} now={0} playing={false} />
					</div>
				</section>
			</div>
			<div className="stack">
				<section className="card row" style={{ gap: 14 }}>
					{song.artworkUrl && <img className="art" src={song.artworkUrl} alt={`${song.title} のジャケット`} width={68} height={68} />}
					<div style={{ minWidth: 0 }}>
						<h1 className="page-title" style={{ fontSize: 22, letterSpacing: "0.04em" }}>
							{song.title}
						</h1>
						<div className="sub">{song.artistName}</div>
					</div>
				</section>
				<section className="card">
					<h2 className="section-title">この曲の切り抜き</h2>
					<p className="muted">読み込み中…</p>
				</section>
			</div>
		</div>
	</div>
);

const SongPage = () => {
	const { id = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const sharedStart = Number(params.get("t"));
	const sharedEnd = Number(params.get("e"));
	const startAt = Number.isFinite(sharedStart) && sharedStart > 0 ? Math.floor(sharedStart) : undefined;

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
	const current = choosing || broken ? null : (picked ?? fallback);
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
	const timeLabel = clip
		? `${clock(clip.start)} – ${clock(clip.end)}`
		: holdFrom !== null
			? `${clock(Math.max(0, holdFrom - REACTION_LEAD))} → ${clock(now)}`
			: `${clock(now)} / ${clock(duration)}`;

	const hint =
		step === 1
			? playing
				? "いいところが来たら「ここから」を押す"
				: "レコードかバーを押すと、その位置から流れます"
			: step === 2
				? "終わったら「ここまで」を押す"
				: step === 3
					? "バーの端をなぞるか ± で合わせて、種類を選ぶ"
					: "共有するか、フィードで見る";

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

	return (
		<div className="wrap song-page">
			<div className="page-head">
				<Link to="/" className="icon-btn" aria-label="戻る">
					<Back />
				</Link>
				{song.storeUrl && (
					<a className="btn white small" href={song.storeUrl} target="_blank" rel="noopener noreferrer">
						Apple Music で聴く
					</a>
				)}
			</div>

			<div className="song-grid">
				<div className="stack">
					{current ? (
						<>
							{videos.length > 1 && (
								<div className="row" style={{ justifyContent: "space-between", gap: 10, padding: "0 6px" }}>
									<span className="sub small ellipsis" style={{ minWidth: 0 }}>
										{currentVideo?.title ?? song.title}
									</span>
									<button type="button" className="btn small white" onClick={() => setChoosing(true)}>
										動画を変える
									</button>
								</div>
							)}
							<div className="card boom" style={{ padding: 8 }}>
								<div
									className="video tappable"
									onClick={(e) => {
										if (!(e.target as HTMLElement).closest("button")) player.current?.toggle();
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
						</>
					) : (
						<VideoPicker songId={song.id} videos={videos} current={picked} onPick={pickVideo} />
					)}

					{loop && !draft && !posted && (
						<div className="card row" style={{ padding: "12px 18px", justifyContent: "space-between" }}>
							<span className="num">
								{clock(loop.start)}–{clock(loop.end)} をくり返し中
							</span>
							<button type="button" className="btn small" onClick={stopLoop}>
								続きも聴く
							</button>
						</div>
					)}

					{current && (
						<section className="card trim boom" style={{ animationDelay: "0.1s" }}>
							<div className="row" style={{ justifyContent: "space-between" }}>
								<ol className="steps" aria-label="手順">
									{["ここから", "ここまで", "種類"].map((label, i) => {
										const n = i + 1;
										return (
											<li
												key={n}
												aria-current={Math.min(step, 3) === n ? "step" : undefined}
												className={step === 4 || n < step ? "done" : n === step ? "now" : ""}
											>
												<span className="num">{n}</span>
												{label}
											</li>
										);
									})}
								</ol>
							</div>

							<div className="trim-dial">
								<Dial
									size={230}
									len={duration}
									start={(clip ?? marking)?.start ?? -1}
									end={(clip ?? marking)?.end ?? -1}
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
							<p className="hint" aria-live="polite">
								{hint}
							</p>
							<div className="row" style={{ justifyContent: "center", gap: 14 }}>
								<button type="button" className="icon-btn play-btn" aria-label={playing ? "一時停止" : "再生"} onClick={() => player.current?.toggle()}>
									{playing ? <Pause /> : <Play size={16} />}
								</button>
								<div className="time-under" aria-live="polite">
									{timeLabel}
									{clip && <span className="sub small num time-len">{clip.end - clip.start}秒</span>}
								</div>
							</div>
							<Scrubber
								duration={duration}
								now={now}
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

							{step <= 2 && (
								<>
									<button
										type="button"
										className={`btn block tap ${step === 2 ? "yellow" : "dark"} ${playing || holdFrom !== null ? "pulse" : ""}`}
										onClick={() => (!playing && holdFrom === null ? player.current?.toggle() : tapMark())}
									>
										{step === 2 ? "ここまで" : playing ? "ここから" : "再生して始める"}
									</button>
									{holdFrom !== null && (
										<button type="button" className="text-btn" style={{ alignSelf: "center" }} onClick={cancelMark}>
											始まりからやり直す
										</button>
									)}
									<form className="row typed" onSubmit={markTyped}>
										<span className="muted">時間で選ぶ</span>
										<input
											className="input"
											inputMode="numeric"
											placeholder="2:14"
											value={typed}
											onChange={(e) => setTyped(e.target.value)}
											aria-label="時間"
										/>
										<button type="submit" className="btn small">
											決める
										</button>
										<span className="sub small desk-only">スペースキーでもタップできます</span>
									</form>
								</>
							)}

							{draft && (
								<div className="stack">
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
														−
													</button>
													<span className="num nudge-time">{clock(draft[edge])}</span>
													<button type="button" className="icon-btn" aria-label={`${name} +1秒`} disabled={!canUp} onClick={() => nudge(edge, 1)}>
														+
													</button>
												</div>
											);
										})}
									</div>
									<p className="section-title" style={{ margin: 0, textAlign: "center" }}>
										種類を選ぶと投稿されます
									</p>
									<Consent />
									<div className="kinds">
										{KIND_ROWS.map((row) => (
											<div key={row.label} className="kind-row" role="group" aria-label={row.label}>
												<span className="kind-row-label">{row.label}</span>
												<div className={`kind-grid cols-${row.ids.length}`}>
													{row.ids.map((id) => (
														<button key={id} type="button" className="btn kind-btn" disabled={posting || !agreed} onClick={() => post(id)}>
															{kindOf(id).label}
														</button>
													))}
												</div>
											</div>
										))}
									</div>

									<button type="button" className="text-btn" style={{ alignSelf: "center" }} onClick={cancelMark}>
										やめる
									</button>
								</div>
							)}

							{posted && (
								<form className="stack" onSubmit={saveNote}>
									<div className="posted-head boom" role="status">
										<span className="posted-check">
											<Check size={18} />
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
										<p style={{ margin: 0, fontWeight: 700 }}>{posted.moment.body}</p>
									) : (
										<div className="row">
											<input className="input" maxLength={200} placeholder="一言（なくてもいい）" value={note} onChange={(e) => setNote(e.target.value)} />
											<button type="submit" className="btn small" disabled={note.trim().length === 0}>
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
									<button type="button" className="text-btn" style={{ alignSelf: "center" }} onClick={undoPost}>
										取り消して直す
									</button>
									<LoginNudge />
									<div className="row" style={{ justifyContent: "space-between" }}>
										<button type="button" className="text-btn" style={{ color: "var(--sky-deep)" }} onClick={() => setPosted(null)}>
											この曲でもう1つ切り抜く
										</button>
										<Link to="/post" className="text-btn" style={{ color: "var(--sky-deep)" }}>
											ほかの曲を切り抜く
										</Link>
									</div>
								</form>
							)}
							{formError && <p className="error">{formError}</p>}
						</section>
					)}
				</div>

				<div className="stack">
					<section className="card row boom" style={{ gap: 14 }}>
						{song.artworkUrl && <img className="art" src={song.artworkUrl} alt={`${song.title} のジャケット`} width={68} height={68} />}
						<div style={{ minWidth: 0 }}>
							<h1 className="page-title" style={{ fontSize: 22, letterSpacing: "0.04em" }}>
								{song.title}
							</h1>
							<div className="sub">{song.artistName}</div>
						</div>
					</section>

					<section className="card boom" style={{ animationDelay: "0.1s" }}>
						<div className="row" style={{ justifyContent: "space-between" }}>
							<h2 className="section-title">
								{current && videos.length > 1 ? "この動画の切り抜き" : "この曲の切り抜き"} {forVideo.length}
							</h2>
							<select className="select" aria-label="種類で絞る" value={filter} onChange={(e) => setFilter(e.target.value as Kind | "all")}>
								<option value="all">すべて</option>
								{KINDS.map((k) => (
									<option key={k.id} value={k.id}>
										{k.label}
									</option>
								))}
							</select>
						</div>
						{shown.length === 0 && (
							<div className="empty">
								<EmptyArt size={96} />
								<p className="muted">まだ切り抜かれていません。</p>
							</div>
						)}
						<ul className="list boom-list" style={{ marginTop: 8 }}>
							{shown.map((m) => {
								const mine = myTokens[m.id] !== undefined || (detail.ownIds ?? []).includes(m.id);
								return (
									<li key={m.id} className="stack" style={{ gap: 10, padding: "14px 0" }}>
										<div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
											<button
												type="button"
												aria-label={`${clock(m.seconds)}から再生`}
												style={{ border: 0, padding: 0, background: "none" }}
												onClick={() => listen({ start: m.seconds, end: m.endSeconds })}
											>
												<Dial size={56} len={duration} start={m.seconds} end={m.endSeconds} art={song.artworkUrl} playing={false} />
											</button>
											<div style={{ flex: 1, minWidth: 0 }}>
												<div className="row" style={{ gap: 8 }}>
													<span className="num">
														{clock(m.seconds)}–{clock(m.endSeconds)}
													</span>
													<span className="chip" style={{ padding: "1px 10px", fontSize: 12 }}>
														{kindOf(m.kind).label}
													</span>
												</div>
												{m.body && <div style={{ fontWeight: 700, lineHeight: 1.6 }}>{m.body}</div>}
												<div className="meta">
													<span>{timeAgo(m.createdAt)}</span>
													{mine && <span>自分の切り抜き</span>}
												</div>
											</div>
											<MomentMenu moment={m} song={song} mine={mine} onDelete={mine ? () => removeMoment(m) : undefined} />
										</div>
										<ReactionBar momentId={m.id} counts={m.reactions} disabled={mine} />
									</li>
								);
							})}
						</ul>
					</section>
				</div>
			</div>
		</div>
	);
};

export default SongPage;
