import { ChevronRight, CircleCheck, Link2, Play } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, clock, type Video, type VideoKind } from "../api";
import { Back } from "./Icons";

const KIND_ORDER: Record<VideoKind, number> = { official: 0, live: 1, cover: 2, other: 3 };

type Order = "original" | "popular";

const sortVideos = (videos: Video[], order: Order) =>
	[...videos].sort((a, b) =>
		order === "original" ? KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.views ?? -1) - (a.views ?? -1) : (b.views ?? -1) - (a.views ?? -1),
	);

export const PasteForm = ({ songId, message, onAdded }: { songId: string; message?: string; onAdded: (video: Video) => void }) => {
	const [url, setUrl] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		setSending(true);
		setError(null);
		try {
			const { video } = await api.setYoutube(songId, url);
			onAdded(video);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setSending(false);
		}
	};

	return (
		<form className="stack" style={{ gap: 10 }} onSubmit={submit}>
			{message && (
				<p className="muted" style={{ margin: 0 }}>
					{message}
				</p>
			)}
			<input className="input" type="url" placeholder="https://youtu.be/..." value={url} onChange={(e) => setUrl(e.target.value)} required />
			{error && <p className="error">{error}</p>}
			<button type="submit" className="btn dark" disabled={sending} style={{ alignSelf: "flex-start" }}>
				{sending ? "確かめています…" : "この動画で切り抜く"}
			</button>
		</form>
	);
};

const VideoRow = ({ video, current, onPick }: { video: Video; current: boolean; onPick: (video: Video) => void }) => (
	<li>
		<button type="button" className="result" aria-pressed={current} onClick={() => onPick(video)}>
			<span className="vp-thumb">
				<img src={`https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" />
				<Play size={16} aria-hidden="true" />
			</span>
			<span className="video-meta">
				<span className="video-title">{video.title}</span>
				<span className="sub small">{[video.channel, video.seconds ? clock(video.seconds) : null].filter(Boolean).join(" ・ ")}</span>
			</span>
			{current && <CircleCheck className="vp-check" size={22} aria-label="選んでいる動画" />}
		</button>
	</li>
);

type Props = {
	songId: string;
	videos: Video[];
	current: string | null;
	onPick: (video: Video) => void;
	/** first：開いたとき（どの動画で切り抜く？）。change：動画を変えるダイアログの中 */
	mode?: "first" | "change";
};

// 動画を選ぶ。はじめは本家に近い順に数本だけ並べ、「もっと見る」で全部の一覧（並べ替えつき）に進む
const VideoPicker = ({ songId, videos, current, onPick, mode = "first" }: Props) => {
	const [all, setAll] = useState(false);
	const [order, setOrder] = useState<Order>("original");
	const [pasting, setPasting] = useState(videos.length === 0);
	const top = mode === "first" ? 5 : 3;
	const first = mode === "first";

	const paste = pasting ? (
		<PasteForm
			songId={songId}
			message={
				videos.length === 0 ? "この曲の動画が見つかりませんでした。YouTube のリンクを貼ってください。" : "ほかの YouTube の動画のリンクを貼ってください。"
			}
			onAdded={onPick}
		/>
	) : (
		<button type="button" className="vp-paste" onClick={() => setPasting(true)}>
			<Link2 size={15} aria-hidden="true" />
			ほかの動画のリンクを貼る
		</button>
	);

	if (all) {
		return (
			<section className={`vp ${first ? "vp-first" : ""}`} aria-label="動画を選ぶ">
				<div className="vp-allhead">
					<button type="button" className="icon-btn vp-back" aria-label="戻る" onClick={() => setAll(false)}>
						<Back size={16} />
					</button>
					<h2 className="vp-title">切り抜く動画</h2>
				</div>
				<div className="seg vp-seg">
					<button type="button" aria-pressed={order === "original"} onClick={() => setOrder("original")}>
						本家順
					</button>
					<button type="button" aria-pressed={order === "popular"} onClick={() => setOrder("popular")}>
						人気順
					</button>
				</div>
				<ul className="video-list vp-box">
					{sortVideos(videos, order).map((v) => (
						<VideoRow key={v.youtubeId} video={v} current={v.youtubeId === current} onPick={onPick} />
					))}
				</ul>
				{paste}
			</section>
		);
	}

	return (
		<section className={`vp ${first ? "vp-first boom" : ""}`} aria-label="動画を選ぶ">
			<h2 className="vp-title">{first ? "どの動画で切り抜く？" : "切り抜く動画"}</h2>
			{first && videos.length > 0 && <p className="vp-lead">区間の秒は動画ごとに決まります。あとから変えられます。</p>}
			{videos.length > 0 && (
				<ul className={`video-list ${first ? "vp-big" : ""}`}>
					{sortVideos(videos, "original")
						.slice(0, top)
						.map((v) => (
							<VideoRow key={v.youtubeId} video={v} current={v.youtubeId === current} onPick={onPick} />
						))}
				</ul>
			)}
			{videos.length > top && (
				<button type="button" className="vp-more" onClick={() => setAll(true)}>
					<span>
						もっと見る（<span className="num">{videos.length}</span>本）
					</span>
					<ChevronRight size={16} aria-hidden="true" />
				</button>
			)}
			{/* 動画を変えるダイアログでは、ほかの動画が多いときは一覧の画面で貼れるようにして、最初は短く出す */}
			{(first || videos.length <= top) && paste}
		</section>
	);
};

export default VideoPicker;
