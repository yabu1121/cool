import { useState, type FormEvent } from "react";
import { api, clock, type Video, type VideoKind } from "../api";

const KIND_LABEL: Record<VideoKind, string> = { official: "本家", live: "ライブ", cover: "カバー", other: "その他" };
const KIND_ORDER: Record<VideoKind, number> = { official: 0, live: 1, cover: 2, other: 3 };

const viewsText = (n: number | null) => {
	if (n === null) return null;
	if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, "")}億回`;
	if (n >= 10_000) return `${Math.floor(n / 10_000)}万回`;
	return `${n}回`;
};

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

type Props = { songId: string; videos: Video[]; current: string | null; onPick: (video: Video) => void };

const VideoPicker = ({ songId, videos, current, onPick }: Props) => {
	const [order, setOrder] = useState<Order>("original");
	const [pasting, setPasting] = useState(videos.length === 0);

	return (
		<section className="card stack boom" aria-label="動画を選ぶ" style={{ gap: 12 }}>
			<div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
				<h2 className="section-title" style={{ margin: 0 }}>
					切り抜く動画を選ぶ
				</h2>
				{videos.length > 1 && (
					<div className="seg" style={{ background: "var(--pale)" }}>
						<button type="button" aria-pressed={order === "original"} onClick={() => setOrder("original")}>
							本家順
						</button>
						<button type="button" aria-pressed={order === "popular"} onClick={() => setOrder("popular")}>
							人気順
						</button>
					</div>
				)}
			</div>
			{videos.length > 0 && (
				<ul className="results video-list" style={{ margin: 0, padding: 0 }}>
					{sortVideos(videos, order).map((v) => (
						<li key={v.youtubeId}>
							<button type="button" className="result" aria-pressed={v.youtubeId === current} onClick={() => onPick(v)}>
								<img className="art thumb" src={`https://i.ytimg.com/vi/${v.youtubeId}/mqdefault.jpg`} alt="" width={112} height={63} loading="lazy" />
								<span className="video-meta">
									<span className="video-title">{v.title}</span>
									<span className="sub small">{[v.channel, v.seconds ? clock(v.seconds) : null, viewsText(v.views)].filter(Boolean).join(" ・ ")}</span>
									<span className={`chip kind-${v.kind}`}>{KIND_LABEL[v.kind]}</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
			{pasting ? (
				<PasteForm
					songId={songId}
					message={
						videos.length === 0 ? "この曲の動画が見つかりませんでした。YouTube のリンクを貼ってください。" : "ほかの YouTube の動画のリンクを貼ってください。"
					}
					onAdded={onPick}
				/>
			) : (
				<button type="button" className="text-btn sub small" style={{ alignSelf: "flex-start" }} onClick={() => setPasting(true)}>
					ほかの動画のリンクを貼る
				</button>
			)}
		</section>
	);
};

export default VideoPicker;
