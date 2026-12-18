import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Search } from "./ui/Icons";
import { api, clock, momentPath, type Resolved, type Song } from "./api";
import { oneEach, useSongSearch } from "./searchSongs";

const LinkResolver = ({ url }: { url: string }) => {
	const navigate = useNavigate();
	const [found, setFound] = useState<{ url: string; data: Resolved | null; error: string | null }>({
		url: "",
		data: null,
		error: null,
	});
	const [busy, setBusy] = useState(false);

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

	const choose = async (song: Song) => {
		setBusy(true);
		try {
			await api.saveSong(song).catch(() => undefined);
			const { youtubeId } = await api.setYoutube(song.id, url);
			const sameVideo = youtubeId === data.youtubeId;
			navigate(sameVideo && data.start !== null ? momentPath(song.id, data.start, undefined, youtubeId) : `/songs/${song.id}?v=${youtubeId}`);
		} catch {
			setBusy(false);
		}
	};

	return (
		<div className="resolved card" style={{ marginTop: 8, padding: 16 }}>
			<p className="section-title" style={{ margin: "0 0 4px 4px" }}>
				どの曲ですか？{data.start !== null && <span className="num sub small"> {clock(data.start)} から</span>}
			</p>
			{data.candidates.length === 0 && <p className="muted">曲が見つかりませんでした。曲名で探してみてください。</p>}
			<ul className="results" style={{ margin: 0, padding: 0 }}>
				{data.candidates.map((s) => (
					<li key={s.id}>
						<button type="button" className="result" disabled={busy} onClick={() => choose(s)}>
							{s.artworkUrl && <img className="art" src={s.artworkUrl} alt="" width={48} height={48} />}
							<span>
								<span className="title">{s.title}</span>
								<span className="sub small">{s.artistName}</span>
							</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
};

const SongSearch = ({ placeholder = "曲名・アーティスト名、または YouTube のリンクを貼る" }: { placeholder?: string }) => {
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
					onChange={(e) => setQ(e.target.value)}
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
						<li key={s.id}>
							<Link to={`/songs/${s.id}`} state={{ song: s }} className="result">
								{s.artworkUrl && <img className="art" src={s.artworkUrl} alt="" width={48} height={48} />}
								<span>
									<span className="title">{s.title}</span>
									<span className="sub small">{s.artistName}</span>
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</section>
	);
};

export default SongSearch;
