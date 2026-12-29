import { ChevronRight, Link2, MicVocal, Scissors, Search, CircleX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { cutPath, api, clock, isYoutubeLink, KINDS, kindOf, songLength, type Kind, type Song, type SongSummary } from "../api";
import { useCached } from "../cache";
import { artistSongsItunes } from "../itunes";
import { oneEach, useSongSearch } from "../searchSongs";
import { useAllSongs, useSongList } from "../songList";
import { LinkResolver } from "../SongSearch";
import Dial from "../ui/Dial";
import { Back } from "../ui/Icons";
import PullToRefresh from "../ui/PullToRefresh";
import SettingsButton from "../ui/SettingsButton";
import { useWide } from "../ui/useWide";

const isKind = (v: string | null): v is Kind => KINDS.some((k) => k.id === v);
const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

// 切り抜かれた曲の行：円盤（いちばん反応の多い区間）・曲名・アーティストと本数・多い種類の札を2つまで
const SongRow = ({ s, kind }: { s: SongSummary; kind?: Kind }) => {
	const top2 = (Object.entries(s.kinds) as [Kind, number][]).sort((a, b) => b[1] - a[1]).slice(0, 2);
	return (
		<li>
			<Link to={`/songs/${s.song.id}`} state={{ song: s.song }} className="ex-row">
				<Dial size={52} len={songLength(s.song)} start={s.top.seconds} end={s.top.endSeconds} art={s.song.artworkUrl} playing={false} />
				<span className="ex-row-main">
					<span className="ex-row-title ellipsis">{s.song.title}</span>
					<span className="sub small ellipsis">
						{s.song.artistName}・切り抜き <span className="num">{s.total}</span>
					</span>
					{top2.length > 0 && (
						<span className="ex-tags">
							{top2.map(([k, n]) => (
								<span key={k} className={`ex-tag ${k === kind ? "on" : ""}`}>
									{kindOf(k).label} <span className="num">{n}</span>
								</span>
							))}
						</span>
					)}
				</span>
				<ChevronRight size={16} className="ex-chev" aria-hidden="true" />
			</Link>
		</li>
	);
};

// まだ切り抜かれていない曲の行：ジャケット（区間の弧はなし）と「切り抜く」
const NotYetRow = ({ song }: { song: Song }) => (
	<li>
		<div className="ex-row">
			<Dial size={52} len={songLength(song)} start={-1} end={-1} art={song.artworkUrl} playing={false} />
			<span className="ex-row-main">
				<span className="ex-row-title ellipsis">{song.title}</span>
				<span className="sub small ellipsis">
					{song.artistName}
					{song.durationMs ? (
						<>
							・<span className="num">{clock(songLength(song))}</span>
						</>
					) : null}
				</span>
			</span>
			<Link to={cutPath(song.id)} state={{ song }} className="btn yellow small ex-cut" aria-label={`${song.title} を切り抜く`}>
				<Scissors size={15} aria-hidden="true" />
				切り抜く
			</Link>
		</div>
	</li>
);

const AppleNote = () => <p className="sub small ex-apple">曲の情報は Apple Music から</p>;

// アーティストの曲：cool にある曲が先、そのあと Apple Music にあるまだの曲
const ArtistView = ({ id, name, onBack }: { id: string; name: string; onBack: () => void }) => {
	const cool = useCached(`artist:${id}`, () => api.artist(id));
	const apple = useCached(`artist-apple:${id}`, () => artistSongsItunes(id).catch(() => [] as Song[]));
	const clipped = cool.data?.songs ?? [];
	const inCool = new Set([...clipped.map((s) => s.song.id)]);
	const rest = oneEach([...(cool.data?.others ?? []), ...(apple.data ?? [])].filter((s) => !inCool.has(s.id)));
	const seen = new Set<string>();
	const notYet = rest.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
	return (
		<section className="ex-artist" aria-label={`${name} の曲`}>
			<div className="ex-artist-head">
				<button type="button" className="icon-btn ex-back" aria-label="戻る" onClick={onBack}>
					<Back size={16} />
				</button>
				<div style={{ minWidth: 0 }}>
					<h2 className="ex-artist-name ellipsis">{name}</h2>
					<div className="sub small">
						cool に <span className="num">{clipped.length}</span>曲
						{apple.data && (
							<>
								・まだ <span className="num">{notYet.length}</span>曲
							</>
						)}
					</div>
				</div>
			</div>
			{cool.error && <p className="error">{cool.error}</p>}
			{!cool.data && !cool.error && <p className="muted">読み込み中…</p>}
			{clipped.length > 0 && (
				<>
					<h3 className="ex-sec">曲・cool で切り抜かれた</h3>
					<ul className="ex-card">
						{clipped.map((s) => (
							<SongRow key={s.song.id} s={s} />
						))}
					</ul>
				</>
			)}
			{notYet.length > 0 && (
				<>
					<h3 className="ex-sec">曲・まだ切り抜かれていない</h3>
					<ul className="ex-card">
						{notYet.map((s) => (
							<NotYetRow key={s.id} song={s} />
						))}
					</ul>
				</>
			)}
			<AppleNote />
		</section>
	);
};

type Tab = "all" | "songs" | "artists";

// 打ったとき：アーティスト → 曲・cool で切り抜かれた → 曲・まだ切り抜かれていない
const Results = ({
	term,
	songs,
	all,
	error,
	searching,
	wide,
	onArtist,
}: {
	term: string;
	songs: Song[];
	all: SongSummary[];
	error: string | null;
	searching: boolean;
	wide: boolean;
	onArtist: (id: string, name: string) => void;
}) => {
	const [tab, setTab] = useState<Tab>("all");
	const q = norm(term);
	const byId = new Map(all.map((s) => [s.song.id, s]));
	const found = oneEach(songs);
	// cool の曲は、Apple の結果に出なくても曲名・アーティスト名が合えば出す
	const clipped = all.filter((s) => norm(s.song.title).includes(q) || norm(s.song.artistName).includes(q));
	for (const s of found) {
		const sum = byId.get(s.id);
		if (sum && !clipped.includes(sum)) clipped.push(sum);
	}
	const notYet = found.filter((s) => !byId.has(s.id));
	// アーティスト名が合う人だけ。cool の曲の数と、結果に出たまだの曲の数を添える
	const artists = new Map<string, { id: string; name: string; cool: number; more: number }>();
	for (const s of [...clipped.map((c) => c.song), ...notYet]) {
		if (!norm(s.artistName).includes(q)) continue;
		const a = artists.get(s.artistId) ?? { id: s.artistId, name: s.artistName, cool: all.filter((x) => x.song.artistId === s.artistId).length, more: 0 };
		if (!byId.has(s.id)) a.more += 1;
		artists.set(s.artistId, a);
	}
	const artistList = [...artists.values()].slice(0, 3);
	const showArtists = tab !== "songs" && artistList.length > 0;
	const showSongs = tab !== "artists";

	const left = (
		<>
			{showArtists && (
				<>
					<h3 className="ex-sec">アーティスト</h3>
					<ul className="ex-card">
						{artistList.map((a) => (
							<li key={a.id}>
								<button type="button" className="ex-row ex-artist-row" onClick={() => onArtist(a.id, a.name)}>
									<span className="ex-avatar">
										<MicVocal size={20} aria-hidden="true" />
									</span>
									<span className="ex-row-main">
										<span className="ex-row-title ellipsis">{a.name}</span>
										<span className="sub small">
											cool に <span className="num">{a.cool}</span>曲
											{a.more > 0 && (
												<>
													・まだ <span className="num">{a.more}</span>曲
												</>
											)}
										</span>
									</span>
									<ChevronRight size={16} className="ex-chev" aria-hidden="true" />
								</button>
							</li>
						))}
					</ul>
				</>
			)}
			{showSongs && clipped.length > 0 && (
				<>
					<h3 className="ex-sec">曲・cool で切り抜かれた</h3>
					<ul className="ex-card">
						{clipped.slice(0, 10).map((s) => (
							<SongRow key={s.song.id} s={s} />
						))}
					</ul>
				</>
			)}
		</>
	);
	const right = showSongs && notYet.length > 0 && (
		<>
			<h3 className="ex-sec">曲・まだ切り抜かれていない</h3>
			<ul className="ex-card">
				{notYet.map((s) => (
					<NotYetRow key={s.id} song={s} />
				))}
			</ul>
			<AppleNote />
		</>
	);

	return (
		<div className="ex-results">
			<div className="seg ex-tabs" role="group" aria-label="探すもの">
				{(
					[
						["all", "すべて"],
						["songs", "曲"],
						["artists", "アーティスト"],
					] as const
				).map(([id, label]) => (
					<button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
						{label}
					</button>
				))}
			</div>
			{searching && (
				<p className="muted" role="status">
					探しています…
				</p>
			)}
			{error && <p className="error">{error}</p>}
			{!searching && !error && clipped.length === 0 && notYet.length === 0 && <p className="muted">見つかりませんでした。</p>}
			{wide ? (
				<div className="ex-cols">
					<div className="ex-col">{left}</div>
					<div className="ex-col">{right}</div>
				</div>
			) : (
				<div className="ex-col">
					{left}
					{right}
				</div>
			)}
		</div>
	);
};

const ExplorePage = () => {
	const [params, setParams] = useSearchParams();
	const wide = useWide();
	const sort = params.get("sort") === "popular" ? "popular" : "new";
	const kindParam = params.get("kind");
	const kind = isKind(kindParam) ? kindParam : undefined;
	const artistId = params.get("artist");
	const artistName = params.get("an") ?? "";
	const [q, setQ] = useState("");
	const composing = useRef(false);
	const term = q.trim();
	const { isLink, current, searching } = useSongSearch(term, composing);

	const listed = useSongList(sort, kind);
	const allSongs = useAllSongs();
	const list = listed.list?.songs ?? null;
	const all = useMemo(() => allSongs.data?.songs ?? [], [allSongs.data]);
	const kinds = useMemo(() => {
		const totals = new Map<Kind, number>();
		for (const s of all) for (const [k, n] of Object.entries(s.kinds)) totals.set(k as Kind, (totals.get(k as Kind) ?? 0) + (n ?? 0));
		return KINDS.map((k) => ({ ...k, n: totals.get(k.id) ?? 0 })).sort((a, b) => b.n - a.n);
	}, [all]);
	const known = useMemo(() => new Map(all.map((s) => [s.song.id, s])), [all]);

	// 一覧の下の印が近づいたら、続きを読む
	const sentinel = useRef<HTMLDivElement>(null);
	const loadMore = useRef(listed.loadMore);
	useEffect(() => {
		loadMore.current = listed.loadMore;
	});
	const autoLoad = listed.hasMore && !listed.failed;
	useEffect(() => {
		const el = sentinel.current;
		if (!el) return;
		const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMore.current(), { rootMargin: "400px" });
		io.observe(el);
		return () => io.disconnect();
	}, [autoLoad, list?.length]);

	const setParam = (name: string, value: string | null) => {
		const next = new URLSearchParams(params);
		if (value === null) next.delete(name);
		else next.set(name, value);
		setParams(next, { replace: true });
	};
	const openArtist = (id: string, name: string) => {
		const next = new URLSearchParams(params);
		next.set("artist", id);
		next.set("an", name);
		setParams(next);
	};
	const closeArtist = () => {
		const next = new URLSearchParams(params);
		next.delete("artist");
		next.delete("an");
		setParams(next, { replace: true });
	};

	const search = (
		<label className="search ex-search">
			{isYoutubeLink(term) ? <Link2 size={18} aria-hidden="true" /> : <Search />}
			<input
				type="search"
				aria-label="曲名・アーティスト名で探す"
				placeholder="曲名・アーティスト名で探す"
				value={q}
				onChange={(e) => {
					setQ(e.target.value);
					if (artistId) closeArtist();
				}}
				onCompositionStart={() => {
					composing.current = true;
				}}
				onCompositionEnd={(e) => {
					composing.current = false;
					setQ(e.currentTarget.value);
				}}
			/>
			{q && (
				<button type="button" className="ex-clear" aria-label="消す" onClick={() => setQ("")}>
					<CircleX size={18} aria-hidden="true" />
				</button>
			)}
		</label>
	);

	const kindPicker = (
		<div className="ex-kinds" role="group" aria-label="種類で絞る">
			{!wide && (
				<button type="button" aria-pressed={!kind} onClick={() => setParam("kind", null)}>
					すべて
				</button>
			)}
			{kinds.map((k) => (
				<button
					key={k.id}
					type="button"
					aria-pressed={kind === k.id}
					className={k.n === 0 ? "zero" : ""}
					onClick={() => setParam("kind", kind === k.id ? null : k.id)}
				>
					<span>{k.label}</span>
					<span className="num">{k.n}</span>
				</button>
			))}
		</div>
	);

	const songsCard = (
		<section className="ex-all">
			<div className="ex-all-head">
				<h2 className="ex-all-title">
					{kind ? `${kindOf(kind).label}の曲` : "すべての曲"} <span className="num">{listed.list?.total ?? ""}</span>
				</h2>
				<div className="seg ex-sort">
					<button type="button" aria-pressed={sort === "new"} onClick={() => setParam("sort", null)}>
						新しい順
					</button>
					<button type="button" aria-pressed={sort === "popular"} onClick={() => setParam("sort", "popular")}>
						多い順
					</button>
				</div>
			</div>
			{listed.error && <p className="error">{listed.error}</p>}
			{!list && !listed.error && <p className="muted">読み込み中…</p>}
			{list && list.length === 0 && <p className="muted">まだ切り抜かれた曲がありません。</p>}
			<ul className="ex-list">
				{list?.map((s) => (
					<SongRow key={s.song.id} s={s} kind={kind} />
				))}
			</ul>
			{autoLoad && (
				<div ref={sentinel} className="ex-more muted" role="status">
					読み込み中…
				</div>
			)}
			{listed.failed && (
				<div className="ex-more">
					<button type="button" className="btn pale small" onClick={listed.loadMore}>
						続きを読み込む
					</button>
				</div>
			)}
		</section>
	);

	const body = artistId ? (
		<ArtistView id={artistId} name={artistName} onBack={closeArtist} />
	) : isLink ? (
		<div className="ex-link">
			<LinkResolver url={term} known={known} />
		</div>
	) : term ? (
		<Results term={term} songs={current?.songs ?? []} all={all} error={current?.error ?? null} searching={searching} wide={wide} onArtist={openArtist} />
	) : wide ? (
		<div className="ex-browse">
			<div className="ex-side">
				<h2 className="ex-sec">種類から</h2>
				{kindPicker}
			</div>
			{songsCard}
		</div>
	) : (
		<>
			{kindPicker}
			{songsCard}
		</>
	);

	return (
		<div className="ex">
			{/* スマホのブラウザは、いちばん上で下に引っぱると読み直す */}
			<PullToRefresh enabled={!wide} onRefresh={() => Promise.all([listed.reload(), allSongs.reload()])} />
			<div className="ex-head">
				<h1 className="page-title">曲を探す</h1>
				<span className="sp-only">
					<SettingsButton />
				</span>
				{search}
			</div>
			{body}
		</div>
	);
};

export default ExplorePage;
