import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, clock, kindOf, songLength, type Moment, type Song } from "../api";
import YouTubePlayer, { type PlayerHandle } from "../YouTubePlayer";
import Dial from "../ui/Dial";
import ReactionBar from "../ui/ReactionBar";
import { track } from "../track";

const SharedPage = () => {
	const { id = "" } = useParams();
	const [data, setData] = useState<{ id: string; moment: Moment; song: Song } | null>(null);
	const [error, setError] = useState<{ id: string; message: string } | null>(null);
	const [loop, setLoop] = useState(true);
	const [muted, setMuted] = useState(false);
	const player = useRef<PlayerHandle>(null);

	useEffect(() => {
		let on = true;
		api
			.moment(id)
			.then((r) => {
				if (!on) return;
				setData({ id, ...r });
				track("share_open", { momentId: r.moment.id, songId: r.song.id });
			})
			.catch((e: Error) => on && setError({ id, message: e.message }));
		return () => {
			on = false;
		};
	}, [id]);

	const current = data?.id === id ? data : null;
	const range = useMemo(() => (current ? { start: current.moment.seconds, end: current.moment.endSeconds } : null), [current]);

	if (error?.id === id) return <p className="error wrap">{error.message}</p>;
	if (!current || !range) return <p className="muted wrap">読み込み中…</p>;
	const { moment, song } = current;

	return (
		<div className="wrap stack shared-page">
			<div className="page-head">
				<span className="chip" style={{ background: "rgba(255,255,255,0.85)" }}>
					届いた切り抜き
				</span>
				<Link to="/" className="btn white small">
					cool を開く
				</Link>
			</div>

			<div className="shared-grid">
				<div className="card boom" style={{ padding: 8 }}>
					<div
						className="video tappable"
						onClick={(e) => {
							if (!(e.target as HTMLElement).closest("button")) player.current?.toggle();
						}}
					>
						{(moment.youtubeId ?? song.youtubeId) ? (
							<YouTubePlayer
								ref={player}
								videoId={(moment.youtubeId ?? song.youtubeId)!}
								startAt={moment.seconds}
								loop={loop ? range : null}
								onTick={() => undefined}
								onMuted={setMuted}
								onUnplayable={() => undefined}
							/>
						) : (
							<div className="video-empty">この曲の動画はまだありません</div>
						)}
						{muted && (
							<button type="button" className="btn white unmute" onClick={() => player.current?.unmute()}>
								タップで音を出す
							</button>
						)}
					</div>
				</div>

				<section className="card stack boom" style={{ animationDelay: "0.1s" }}>
					<div className="row" style={{ gap: 16 }}>
						<Dial size={130} len={songLength(song)} start={moment.seconds} end={moment.endSeconds} art={song.artworkUrl} />
						<div style={{ minWidth: 0 }}>
							<div className="title" style={{ fontSize: 18 }}>
								{song.title}
							</div>
							<div className="sub small">{song.artistName}</div>
							<div className="row" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
								<span className="num" style={{ whiteSpace: "nowrap" }}>
									{clock(moment.seconds)}–{clock(moment.endSeconds)}
								</span>
								<span className="chip">{kindOf(moment.kind).label}</span>
							</div>
						</div>
					</div>
					{moment.body && <p style={{ margin: 0, fontSize: 19, fontWeight: 700, lineHeight: 1.6 }}>{moment.body}</p>}
					<div className="row" style={{ justifyContent: "space-between" }}>
						<span className="num small sub">{loop ? "この区間をくり返し中" : "続きを再生中"}</span>
						<button type="button" className="btn small" onClick={() => setLoop(!loop)}>
							{loop ? "続きも聴く" : "くり返しに戻す"}
						</button>
					</div>
					<ReactionBar momentId={moment.id} counts={moment.reactions} />
					<Link to={`/songs/${song.id}${moment.youtubeId ? `?v=${moment.youtubeId}` : ""}`} className="btn dark block">
						自分もこの曲を切り抜く
					</Link>
					<Link to={`/songs/${song.id}${moment.youtubeId ? `?v=${moment.youtubeId}` : ""}`} className="btn block">
						この曲のほかの切り抜き
					</Link>
				</section>
			</div>
			<div className="legal-links" style={{ justifyContent: "center", fontWeight: 500, fontSize: 12 }}>
				<Link to="/terms">利用規約</Link>
				<Link to="/privacy">プライバシーポリシー</Link>
				<Link to="/settings#contact">問い合わせ</Link>
			</div>
		</div>
	);
};

export default SharedPage;
