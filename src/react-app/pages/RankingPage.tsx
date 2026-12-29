import { Crown, Scissors, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, clock, KINDS, kindOf, songLength, type Kind, type MomentRanking, type Period, type Song, type SongRanking } from "../api";
import { rememberSongs, useCached } from "../cache";
import Dial from "../ui/Dial";
import PullToRefresh from "../ui/PullToRefresh";
import SettingsButton from "../ui/SettingsButton";
import { blockedAuthors, visibleTo } from "../ui/store";
import { useWide } from "../ui/useWide";

const PERIODS: { id: Period; label: string }[] = [
	{ id: "week", label: "今週" },
	{ id: "month", label: "今月" },
	{ id: "all", label: "全期間" },
];

// 種類の札の並び（声と歌詞を先に）
const KIND_ORDER: Kind[] = ["vocal", "lyrics", "intro", "guitar", "bass", "drums", "riff"];

const isKind = (v: string | null): v is Kind => KINDS.some((k) => k.id === v);

type Row = { key: string; to: string; song: Song; start: number; end: number; sub: string; score: number };

// 表彰台の並び（左から 2位・1位・3位）と大きさ
const PODIUM = [1, 0, 2];
const dialSize = (rank: number, wide: boolean) => (rank === 0 ? (wide ? 250 : 118) : wide ? 180 : 84);

const Score = ({ type, n, big = false }: { type: "moments" | "songs"; n: number; big?: boolean }) => (
	<span className={`rk-score num ${big ? "big" : ""}`} aria-label={type === "moments" ? `リアクション ${n}` : `切り抜き ${n}本`}>
		{type === "moments" ? <Zap size={big ? 15 : 13} aria-hidden="true" /> : <Scissors size={big ? 15 : 13} aria-hidden="true" />}
		{n}
	</span>
);

const RankingPage = () => {
	const [params, setParams] = useSearchParams();
	const wide = useWide();
	const periodParam = params.get("period");
	const period: Period = periodParam === "month" || periodParam === "all" ? periodParam : "week";
	const kindParam = params.get("kind");
	const kind: Kind | "all" = isKind(kindParam) ? kindParam : "all";
	const type = params.get("type") === "songs" ? "songs" : "moments";
	const blocked = blockedAuthors.use();
	// 「切り抜き・今週・すべて」はフィードの「今週の人気」と同じものなので、置き場も同じ
	const rankKey = `rank:${type}:${period}:${kind}`;
	const load = (offset: number) =>
		(type === "moments" ? api.rankMoments(period, kind, offset) : api.rankSongs(period, kind, offset)).then((r) => {
			rememberSongs("moments" in r ? r.moments.map((m) => m.song) : r.songs.map((s) => s.song));
			return r;
		});
	const fetched = useCached<MomentRanking | SongRanking>(rankKey, () => load(0));
	// 下までスクロールしたら、続き（100位まで）を読み足す。最初の分は置き場に持ち、続きはこの画面の中だけで持つ
	const [more, setMore] = useState<{ key: string; pages: (MomentRanking | SongRanking)[]; loading: boolean; failed?: boolean }>({
		key: rankKey,
		pages: [],
		loading: false,
	});
	const extra = more.key === rankKey ? more : { key: rankKey, pages: [], loading: false, failed: false };
	const last = extra.pages.length > 0 ? extra.pages[extra.pages.length - 1] : fetched.data;
	const hasMore = !!last?.hasMore;
	const all = useMemo((): MomentRanking | SongRanking | undefined => {
		const r = fetched.data;
		if (!r) return undefined;
		if ("moments" in r) return { ...r, moments: [...r.moments, ...extra.pages.flatMap((p) => ("moments" in p ? p.moments : []))] };
		return { ...r, songs: [...r.songs, ...extra.pages.flatMap((p) => ("songs" in p ? p.songs : []))] };
	}, [fetched.data, extra.pages]);
	const count = all ? ("moments" in all ? all.moments.length : all.songs.length) : 0;
	const loadMore = () => {
		if (!hasMore || extra.loading) return;
		setMore({ ...extra, loading: true, failed: false });
		load(count)
			// 読んでいるあいだに期間や種類を変えたら、届いた分は捨てる
			.then((r) => setMore((m) => (m.key === rankKey ? { key: rankKey, pages: [...m.pages, r], loading: false } : m)))
			.catch(() => setMore((m) => (m.key === rankKey ? { ...m, loading: false, failed: true } : m)));
	};
	const refresh = () => {
		setMore({ key: rankKey, pages: [], loading: false });
		return fetched.reload();
	};
	const rows = useMemo((): Row[] | null => {
		const r = all;
		if (!r) return null;
		if ("moments" in r)
			return visibleTo(r.moments, blocked).map((m) => ({
				key: String(m.id),
				to: `/c/${m.id}`,
				song: m.song,
				start: m.seconds,
				end: m.endSeconds,
				sub: `${kindOf(m.kind).label}・${clock(m.seconds)}`,
				score: period === "all" ? m.likes : m.periodLikes,
			}));
		// 曲のランキングは、円盤に区間を出さず、数は切り抜きの本数
		return r.songs.map((s) => ({
			key: s.song.id,
			to: `/songs/${s.song.id}`,
			song: s.song,
			start: -1,
			end: -1,
			sub: s.song.artistName,
			score: s.posts,
		}));
	}, [all, blocked, period]);
	const periodLabel = PERIODS.find((p) => p.id === period)?.label ?? "";

	const setParam = (name: string, value: string | null) => {
		const next = new URLSearchParams(params);
		if (value === null) next.delete(name);
		else next.set(name, value);
		setParams(next, { replace: true });
	};

	const podium = rows?.slice(0, 3) ?? [];
	const rest = rows?.slice(3) ?? [];
	// 一覧の下の印が見えたら続きを読む。PC は一覧の中をスクロールするので、その中で見る
	const listBox = useRef<HTMLOListElement>(null);
	const sentinel = useRef<HTMLLIElement>(null);
	const loadMoreRef = useRef(loadMore);
	useEffect(() => {
		loadMoreRef.current = loadMore;
	});
	useEffect(() => {
		const el = sentinel.current;
		if (!el) return;
		const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMoreRef.current(), {
			root: wide ? listBox.current : null,
			rootMargin: "200px",
		});
		io.observe(el);
		return () => io.disconnect();
	}, [wide, hasMore, rest.length, extra.failed]);
	const empty = rows !== null && rows.length === 0;
	const kindLabel = kind === "all" ? null : kindOf(kind).label;

	const emptyNote = (
		<div className="rk-empty">
			<p className="rk-empty-title">
				{periodLabel}の{kindLabel ? `「${kindLabel}」の` : ""}切り抜きは
				<br />
				まだありません
			</p>
			<p className="sub">最初の1つになりませんか</p>
			<Link to="/post" className="btn yellow rk-empty-btn">
				<Scissors size={18} aria-hidden="true" />
				{kindLabel ? `${kindLabel}で切り抜く` : "切り抜く"}
			</Link>
		</div>
	);

	return (
		<div className="rk">
			{/* スマホのブラウザは、いちばん上で下に引っぱると読み直す */}
			<PullToRefresh enabled={!wide} onRefresh={refresh} />
			<div className="rk-head">
				<div className="rk-title">
					<h1 className="page-title">ランキング</h1>
					<div className="sub small">{type === "moments" ? "リアクションが多い切り抜き" : "切り抜きが多い曲"}</div>
				</div>
				<span className="sp-only">
					<SettingsButton />
				</span>
				<div className="rk-switches">
					<div className="seg" role="group" aria-label="期間">
						{PERIODS.map((p) => (
							<button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setParam("period", p.id === "week" ? null : p.id)}>
								{p.label}
							</button>
						))}
					</div>
					<div className="seg" role="group" aria-label="切り抜きか曲か">
						<button type="button" aria-pressed={type === "moments"} onClick={() => setParam("type", null)}>
							切り抜き
						</button>
						<button type="button" aria-pressed={type === "songs"} onClick={() => setParam("type", "songs")}>
							曲
						</button>
					</div>
				</div>
			</div>

			<div className="rk-kinds" role="group" aria-label="種類">
				<button type="button" aria-pressed={kind === "all"} onClick={() => setParam("kind", null)}>
					すべて
				</button>
				{KIND_ORDER.map((id) => (
					<button key={id} type="button" aria-pressed={kind === id} onClick={() => setParam("kind", id)}>
						{kindOf(id).label}
					</button>
				))}
			</div>

			{fetched.error && <p className="error">{fetched.error}</p>}
			{!rows && !fetched.error && <p className="muted">読み込み中…</p>}

			{rows && (
				<div className="rk-body">
					<section className="rk-podium" aria-label="上位3つ">
						<div className="rk-stands">
							{PODIUM.map((rank) => {
								const r = podium[rank];
								const n = rank + 1;
								const content = (
									<>
										<span className={`rk-badge r${n}`}>
											<Crown size={wide ? 15 : 12} aria-hidden="true" />
											<span className="num">{n}</span>位
										</span>
										{r ? (
											<Dial size={dialSize(rank, wide)} len={songLength(r.song)} start={r.start} end={r.end} art={r.song.artworkUrl} playing={rank === 0} />
										) : (
											<Dial size={dialSize(rank, wide)} len={1} start={-1} end={-1} art="#4E5662" playing={false} />
										)}
										{r ? (
											<>
												<span className="rk-name ellipsis">{r.song.title}</span>
												<span className="sub small ellipsis rk-sub">{r.sub}</span>
												<Score type={type} n={r.score} big={rank === 0} />
											</>
										) : (
											<span className="sub rk-none">まだありません</span>
										)}
									</>
								);
								return r ? (
									<Link key={n} to={r.to} className={`rk-stand r${n}`} aria-label={`${n}位 ${r.song.title}`}>
										{content}
									</Link>
								) : (
									<div key={n} className={`rk-stand r${n} blank`}>
										{content}
									</div>
								);
							})}
						</div>
						{wide && (
							<div className="rk-steps" aria-hidden="true">
								{PODIUM.map((rank) => (
									<span key={rank} className={`rk-step r${rank + 1}`}>
										<span className="num">{rank + 1}</span>
									</span>
								))}
							</div>
						)}
					</section>

					{empty ? (
						<section className="rk-list rk-list-empty">{emptyNote}</section>
					) : rest.length === 0 ? (
						// PC は右の一覧の場所を残す（表彰台が横いっぱいに広がらないように）
						wide && (
							<section className="rk-list rk-list-empty">
								<p className="muted" style={{ textAlign: "center" }}>
									4位からはまだありません
								</p>
							</section>
						)
					) : (
						rest.length > 0 && (
							<section className="rk-list">
								<ol ref={listBox}>
									{rest.map((r, i) => (
										<li key={r.key}>
											<Link to={r.to} className="rk-row">
												<span className="num rk-no">{i + 4}</span>
												<Dial size={48} len={songLength(r.song)} start={r.start} end={r.end} art={r.song.artworkUrl} playing={false} />
												<span className="rk-row-main">
													<span className="rk-row-title ellipsis">{r.song.title}</span>
													<span className="sub small ellipsis">{type === "moments" ? `${r.song.artistName}・${r.sub}` : r.sub}</span>
												</span>
												<Score type={type} n={r.score} />
											</Link>
										</li>
									))}
									{hasMore && extra.failed && (
										<li className="rk-more">
											<button type="button" className="btn pale small" onClick={loadMore}>
												続きを読み込む
											</button>
										</li>
									)}
									{hasMore && !extra.failed && (
										<li ref={sentinel} className="rk-more">
											<span className="sub small">{extra.loading ? "読み込み中…" : ""}</span>
										</li>
									)}
								</ol>
							</section>
						)
					)}
				</div>
			)}
		</div>
	);
};

export default RankingPage;
