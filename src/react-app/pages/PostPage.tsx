import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { cutPath, api, songLength, type Me, type Song } from "../api";
import { useCached } from "../cache";
import { lookupManyItunes } from "../itunes";
import SongSearch, { SongResult } from "../SongSearch";
import Dial from "../ui/Dial";
import { Close } from "../ui/Icons";
import SendSheet from "../ui/SendSheet";
import { heardSongs } from "../heard";
import { track } from "../track";
import { feedTour, markGuideSeen, markPickGuideSeen, pickGuideSeen } from "../ui/guideStore";

// お返しに選べる、自分の切り抜きの数（新しい順）
const OWN_MAX = 12;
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

type RowItem = { song: Song; to: string; clip: [number, number] };

// 押すとその曲の切り抜く画面へ進む、横に並べた曲
const SongRow = ({ title, items }: { title: string; items: RowItem[] }) => {
	if (items.length === 0) return null;
	return (
		<section className="stack" style={{ gap: 10 }} aria-label={title}>
			<h2 className="section-title" style={{ marginLeft: 4 }}>
				{title}
			</h2>
			<div className="recent boom-list">
				{items.map(({ song, to, clip }) => (
					<Link key={song.id} to={to} state={{ song }} className="recent-item">
						<Dial size={84} len={songLength(song)} start={-1} end={-1} others={[clip]} art={song.artworkUrl} playing={false} />
						<span className="small ellipsis" style={{ fontWeight: 700, maxWidth: 100 }}>
							{song.title}
						</span>
					</Link>
				))}
			</div>
		</section>
	);
};

const PostPage = () => {
	const [me, setMe] = useState<Me | null>(null);
	const [typing, setTyping] = useState(false);
	// 届いた切り抜きの「お返しに1曲送る」から来た
	const reply = useSearchParams()[0].has("reply");
	const [sending, setSending] = useState<NonNullable<Me>["mine"][number] | null>(null);
	const own = reply ? (me?.mine ?? []).slice(0, OWN_MAX) : [];
	const [heard] = useState(heardSongs);
	const suggested = useCached<Suggested>("post:suggested", loadSuggested).data;
	// 初めての人への案内。お返しを選びに来た人には出さない
	const [guided, setGuided] = useState(() => !reply && !pickGuideSeen());
	const endGuide = () => {
		if (!guided) return;
		markPickGuideSeen();
		setGuided(false);
	};

	useEffect(() => {
		track("post_open");
		// フィードで誘われて来たら、フィードの案内はそこで終わり
		if (feedTour.leg === "cut") markGuideSeen();
		api
			.me()
			.then(setMe)
			.catch(() => setMe(null));
	}, []);

	const recent = useMemo(() => {
		const shown = new Set(heard.map((h) => h.song.id));
		const seen = new Map<string, NonNullable<Me>["reacted"][number]>();
		for (const m of [...(me?.reacted ?? []), ...(me?.mine ?? [])]) if (!seen.has(m.song.id) && !shown.has(m.song.id)) seen.set(m.song.id, m);
		return [...seen.values()].slice(0, 8);
	}, [me, heard]);

	return (
		<div
			className="post-page"
			onClickCapture={(e) => {
				if ((e.target as Element).closest('a[href^="/songs/"]')) endGuide();
			}}
		>
			<div className="wrap stack">
				<div className="page-head">
					<h1 className="page-title">{reply ? "お返しに1曲送る" : "どの曲を切り抜く？"}</h1>
					<Link to="/" className="icon-btn" aria-label="閉じる">
						<Close />
					</Link>
				</div>

				<div className={`boom ${guided ? "tour-ring tour-pick" : ""}`} style={{ animationDelay: "0.1s" }}>
					<SongSearch
						placeholder="曲名か YouTube のリンク"
						onTyping={(on) => {
							setTyping(on);
							if (on) endGuide();
						}}
					/>
					{guided && (
						<span className="tour-label" role="status">
							好きな曲の名前を入れる
						</span>
					)}
				</div>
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
				{!reply && !typing && (
					<>
						<SongRow
							title="さっき聴いた曲"
							items={heard.map((h) => ({ song: h.song, to: cutPath(h.song.id, h.youtubeId), clip: [h.seconds, h.endSeconds] }))}
						/>
						<SongRow title="最近反応した曲" items={recent.map((m) => ({ song: m.song, to: cutPath(m.song.id), clip: [m.seconds, m.endSeconds] }))} />
					</>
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
