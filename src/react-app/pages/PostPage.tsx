import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { cutPath, api, songLength, type Me, type Song } from "../api";
import { useCached } from "../cache";
import { lookupManyItunes } from "../itunes";
import SongSearch, { SongResult } from "../SongSearch";
import Dial from "../ui/Dial";
import { Close } from "../ui/Icons";
import SendSheet from "../ui/SendSheet";
import { track } from "../track";

// お返しに選べる、自分の切り抜きの数（新しい順）
const OWN_MAX = 12;

const STEPS = ["曲を選ぶ", "今のとこ！", "切り抜く"];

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
	// 届いた切り抜きの「お返しに1曲送る」から来た
	const reply = useSearchParams()[0].has("reply");
	const [sending, setSending] = useState<NonNullable<Me>["mine"][number] | null>(null);
	const own = reply ? (me?.mine ?? []).slice(0, OWN_MAX) : [];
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
					<h1 className="page-title">{reply ? "お返しに1曲送る" : "切り抜く"}</h1>
					<Link to="/" className="icon-btn" aria-label="閉じる">
						<Close />
					</Link>
				</div>

				{!reply && (
					<ol className="post-steps boom-list" aria-label="手順">
						{STEPS.map((s, i) => (
							<li key={s} className={i === 0 ? "now" : ""}>
								<span className="num">{i + 1}</span>
								{s}
							</li>
						))}
					</ol>
				)}

				{own.length > 0 && !typing && (
					<section className="stack" style={{ gap: 10 }} aria-label="自分の切り抜きから送る">
						<h2 className="section-title" style={{ marginLeft: 4 }}>
							自分の切り抜きから送る
						</h2>
						<div className="recent boom-list">
							{own.map((m) => (
								<button key={m.id} type="button" className="recent-item" onClick={() => setSending(m)}>
									<Dial size={84} len={songLength(m.song)} start={m.seconds} end={m.endSeconds} art={m.song.artworkUrl} playing={false} />
									<span className="small ellipsis" style={{ fontWeight: 700, maxWidth: 100 }}>
										{m.song.title}
									</span>
								</button>
							))}
						</div>
					</section>
				)}
				{sending && <SendSheet moment={sending} song={sending.song} onClose={() => setSending(null)} />}
				{own.length > 0 && (
					<h2 className="section-title" style={{ margin: "4px 0 -8px 4px" }}>
						新しく切り抜いて送る
					</h2>
				)}

				<div className="boom" style={{ animationDelay: "0.1s" }}>
					<SongSearch placeholder="曲名か YouTube のリンク" onTyping={setTyping} />
				</div>
				{!reply && recent.length > 0 && (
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
