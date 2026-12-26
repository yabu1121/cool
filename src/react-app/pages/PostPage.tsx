import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { cutPath, api, songLength, type Me, type Song } from "../api";
import { useCached } from "../cache";
import { lookupManyItunes } from "../itunes";
import SongSearch, { SongResult } from "../SongSearch";
import Dial from "../ui/Dial";
import { Close } from "../ui/Icons";
import { track } from "../track";

const STEPS = ["曲を選ぶ", "流しながら2回タップ", "種類を選ぶ"];

const SUGGESTED = 20;

type Suggested = { title: string; songs: Song[] };

// 文字を打つ前から選べる曲。Apple のランキングが読めないときは、cool でよく切り抜かれている曲を出す
const loadSuggested = async (): Promise<Suggested> => {
	const songs = await api
		.popularSongs()
		.then((r) => lookupManyItunes(r.ids.slice(0, SUGGESTED)))
		.catch(() => []);
	if (songs.length > 0) return { title: "いま人気の曲", songs };
	const clipped = await api.songs("popular");
	return { title: "よく切り抜かれている曲", songs: clipped.songs.slice(0, SUGGESTED).map((s) => s.song) };
};

const PostPage = () => {
	const [me, setMe] = useState<Me | null>(null);
	const [typing, setTyping] = useState(false);
	const suggested = useCached<Suggested>("post:suggested", loadSuggested).data;

	useEffect(() => {
		track("post_open");
		api
			.me()
			.then(setMe)
			.catch(() => setMe(null));
	}, []);

	const recent = useMemo(() => {
		const seen = new Map<string, NonNullable<Me>["reacted"][number]>();
		for (const m of [...(me?.reacted ?? []), ...(me?.mine ?? [])]) if (!seen.has(m.song.id)) seen.set(m.song.id, m);
		return [...seen.values()].slice(0, 8);
	}, [me]);

	return (
		<div className="post-page">
			<div className="wrap stack">
				<div className="page-head">
					<h1 className="page-title">切り抜く</h1>
					<Link to="/" className="icon-btn" aria-label="閉じる">
						<Close />
					</Link>
				</div>

				<ol className="post-steps boom-list" aria-label="手順">
					{STEPS.map((s, i) => (
						<li key={s} className={i === 0 ? "now" : ""}>
							<span className="num">{i + 1}</span>
							{s}
						</li>
					))}
				</ol>

				<div className="boom" style={{ animationDelay: "0.1s" }}>
					<SongSearch placeholder="曲名か YouTube のリンク" onTyping={setTyping} />
				</div>
				<p className="sub small" style={{ margin: "-4px 8px 0" }}>
					曲を選んだあと、<span className="num">2:14</span> のように時間を打っても選べます。
				</p>

				{recent.length > 0 && (
					<section className="stack" style={{ gap: 10 }}>
						<h2 className="section-title" style={{ marginLeft: 4 }}>
							最近反応した曲
						</h2>
						<div className="recent boom-list">
							{recent.map((m) => (
								<Link key={m.song.id} to={cutPath(m.song.id)} className="recent-item">
									<Dial size={84} len={songLength(m.song)} start={-1} end={-1} others={[[m.seconds, m.endSeconds]]} art={m.song.artworkUrl} playing={false} />
									<span className="small ellipsis" style={{ fontWeight: 700, maxWidth: 100 }}>
										{m.song.title}
									</span>
								</Link>
							))}
						</div>
					</section>
				)}

				{!typing && suggested && suggested.songs.length > 0 && (
					<section>
						<h2 className="section-title" style={{ marginLeft: 4 }}>
							{suggested.title}
						</h2>
						<ul className="results">
							{suggested.songs.map((s) => (
								<SongResult key={s.id} song={s} />
							))}
						</ul>
					</section>
				)}
			</div>
		</div>
	);
};

export default PostPage;
