import { Circle, CircleCheck, Play, Scissors } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Search } from "./ui/Icons";
import Dial from "./ui/Dial";
import { api, clock, cutPath, songLength, type Resolved, type Song, type SongSummary } from "./api";
import { oneEach, useSongSearch } from "./searchSongs";

// YouTube のリンクを貼ったとき：動画と始まり、どの曲かの候補（チェックで選ぶ）、その曲で切り抜くボタン
export const LinkResolver = ({ url, known }: { url: string; known?: Map<string, SongSummary> }) => {
	const navigate = useNavigate();
	const [found, setFound] = useState<{ url: string; data: Resolved | null; error: string | null }>({
		url: "",
		data: null,
		error: null,
	});
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState<string | null>(null);
	const [picked, setPicked] = useState<string | null>(null);

	useEffect(() => {
		let active = true;
		api
			.resolve(url)
			.then((data) => active && setFound({ url, data, error: null }))
			.catch((e: Error) => active && setFound({ url, data: null, error: e.message }));
		return () => {
			active = false;
		};
	}, [url]);

	if (found.url !== url) return <p className="muted">動画を調べています…</p>;
	if (found.error || !found.data) return <p className="error">{found.error}</p>;
	const data = found.data;
	const chosen = data.candidates.find((s) => s.id === picked) ?? data.candidates[0] ?? null;

	const choose = async (song: Song) => {
		setBusy(true);
		setFailed(null);
		try {
			await api.saveSong(song).catch(() => undefined);
			const { youtubeId } = await api.setYoutube(song.id, url);
			const sameVideo = youtubeId === data.youtubeId;
			navigate(cutPath(song.id, youtubeId, sameVideo ? data.start : null));
		} catch (e) {
			setFailed(e instanceof Error ? e.message : "切り抜く画面を開けませんでした");
			setBusy(false);
		}
	};

	return (
		<div className="lr">
			<div className="lr-video">
				<span className="lr-thumb">
					<img src={`https://i.ytimg.com/vi/${data.youtubeId}/mqdefault.jpg`} alt="" />
					<Play size={18} aria-hidden="true" />
				</span>
				<span className="lr-meta">
					<span className="lr-title">{data.video.title}</span>
					{data.start !== null && <span className="num lr-start">{clock(data.start)} から</span>}
				</span>
			</div>
			<h2 className="lr-ask">どの曲ですか？</h2>
			{data.candidates.length === 0 ? (
				<p className="muted">曲が見つかりませんでした。曲名で探してみてください。</p>
			) : (
				<div className="lr-list" role="radiogroup" aria-label="どの曲ですか？">
					{data.candidates.map((s) => {
						const sum = known?.get(s.id);
						const on = chosen?.id === s.id;
						return (
							<button key={s.id} type="button" role="radio" aria-checked={on} className="lr-item" onClick={() => setPicked(s.id)}>
								<Dial size={52} len={songLength(s)} start={sum?.top.seconds ?? -1} end={sum?.top.endSeconds ?? -1} art={s.artworkUrl} playing={false} />
								<span className="lr-item-main">
									<span className="lr-item-title ellipsis">{s.title}</span>
									<span className="sub small ellipsis">
										{s.artistName}・{sum ? `切り抜き ${sum.total}` : clock(songLength(s))}
									</span>
								</span>
								{on ? <CircleCheck className="lr-check on" size={24} aria-hidden="true" /> : <Circle className="lr-check" size={24} aria-hidden="true" />}
							</button>
						);
					})}
				</div>
			)}
			{failed && (
				<p className="error" role="alert">
					{failed}
				</p>
			)}
			{chosen && (
				<button type="button" className="btn yellow block lr-go" disabled={busy} onClick={() => choose(chosen)}>
					<Scissors size={18} aria-hidden="true" />
					{data.start !== null ? (
						<>
							この曲の <span className="num">{clock(data.start)}</span> から切り抜く
						</>
					) : (
						"この曲で切り抜く"
					)}
				</button>
			)}
			<p className="sub small lr-note">違うときは、曲名で探してください</p>
		</div>
	);
};

// 押すとその曲を切り抜く画面へ進む行
export const SongResult = ({ song }: { song: Song }) => (
	<li>
		<Link to={cutPath(song.id)} state={{ song }} className="result">
			{song.artworkUrl && <img className="art" src={song.artworkUrl} alt="" width={48} height={48} />}
			<span>
				<span className="title">{song.title}</span>
				<span className="sub small">{song.artistName}</span>
			</span>
		</Link>
	</li>
);

type Props = {
	placeholder?: string;
	// 文字が入っているかが変わったとき
	onTyping?: (typing: boolean) => void;
};

const SongSearch = ({ placeholder = "曲名・アーティスト名、または YouTube のリンクを貼る", onTyping }: Props) => {
	const [q, setQ] = useState("");
	// 待つ長さを決めるだけに使う。確定しても語が同じなら、送った問い合わせはそのまま生かす
	const composing = useRef(false);
	const term = q.trim();
	const { isLink, current, searching } = useSongSearch(term, composing);

	return (
		<section>
			<label className="search">
				<Search />
				<input
					type="search"
					aria-label={placeholder}
					placeholder={placeholder}
					value={q}
					onChange={(e) => {
						setQ(e.target.value);
						onTyping?.(e.target.value.trim().length > 0);
					}}
					onCompositionStart={() => {
						composing.current = true;
					}}
					onCompositionEnd={(e) => {
						composing.current = false;
						setQ(e.currentTarget.value);
					}}
				/>
			</label>
			{isLink && <LinkResolver url={term} />}
			{searching && (
				<p className="muted" role="status">
					探しています…
				</p>
			)}
			{current?.error && <p className="error">{current.error}</p>}
			{current && current.songs.length > 0 && (
				<ul className="results">
					{oneEach(current.songs).map((s) => (
						<SongResult key={s.id} song={s} />
					))}
				</ul>
			)}
		</section>
	);
};

export default SongSearch;
