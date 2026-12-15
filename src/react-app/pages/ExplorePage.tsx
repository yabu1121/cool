import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { api, KINDS, kindOf, songLength, type Kind, type SongSummary } from "../api";
import { rememberSongs, useCached } from "../cache";
import SongSearch from "../SongSearch";
import Dial from "../ui/Dial";
import SettingsButton from "../ui/SettingsButton";
import { useWide } from "../ui/useWide";

const isKind = (v: string | null): v is Kind => KINDS.some((k) => k.id === v);
// PC の「すべての曲」は2列で12曲
const PC_SONGS = 12;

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

const ExplorePage = () => {
	const [params, setParams] = useSearchParams();
	const wide = useWide();
	const sort = params.get("sort") === "popular" ? "popular" : "new";
	const kindParam = params.get("kind");
	const kind = isKind(kindParam) ? kindParam : undefined;

	const loadSongs = (k?: Kind) => () =>
		api.songs(sort, k).then((r) => {
			rememberSongs(r.songs.map((x) => x.song));
			return r;
		});
	const listed = useCached(`songs:${sort}:${kind ?? ""}`, loadSongs(kind));
	// 種類ごとの数は全部の曲から数える（「多い順」で種類なしのときと同じものなので、置き場も同じ）
	const allSongs = useCached("songs:popular:", () => api.songs("popular"));
	const list = listed.data?.songs ?? null;
	const all = useMemo(() => allSongs.data?.songs ?? [], [allSongs.data]);
	const kinds = useMemo(() => {
		const totals = new Map<Kind, number>();
		for (const s of all) for (const [k, n] of Object.entries(s.kinds)) totals.set(k as Kind, (totals.get(k as Kind) ?? 0) + (n ?? 0));
		return KINDS.map((k) => ({ ...k, n: totals.get(k.id) ?? 0 })).sort((a, b) => b.n - a.n);
	}, [all]);

	const setParam = (name: string, value: string | null) => {
		const next = new URLSearchParams(params);
		if (value === null) next.delete(name);
		else next.set(name, value);
		setParams(next, { replace: true });
	};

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
					{kind ? `${kindOf(kind).label}の曲` : "すべての曲"} <span className="num">{list?.length ?? ""}</span>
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
				{(wide ? list?.slice(0, PC_SONGS) : list)?.map((s) => (
					<SongRow key={s.song.id} s={s} kind={kind} />
				))}
			</ul>
		</section>
	);

	const body = wide ? (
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
			<div className="ex-head">
				<h1 className="page-title">曲を探す</h1>
				<span className="sp-only">
					<SettingsButton />
				</span>
			</div>
			<SongSearch placeholder="曲名・アーティスト名" />
			{body}
		</div>
	);
};

export default ExplorePage;
