import { Scissors, Zap } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { api, clock, KINDS, kindOf, songLength, type Kind, type MomentRanking, type Period, type Song, type SongRanking } from "../api";
import { rememberSongs, useCached } from "../cache";
import Dial from "../ui/Dial";
import SettingsButton from "../ui/SettingsButton";
import { blockedAuthors, visibleTo } from "../ui/store";
import EmptyArt from "../ui/EmptyArt";

const PERIODS: { id: Period; label: string }[] = [
	{ id: "week", label: "今週" },
	{ id: "month", label: "今月" },
	{ id: "all", label: "全期間" },
];

// 種類の札の並び（声と歌詞を先に）
const KIND_ORDER: Kind[] = ["vocal", "lyrics", "intro", "guitar", "bass", "drums", "riff"];

const isKind = (v: string | null): v is Kind => KINDS.some((k) => k.id === v);

type Row = { key: string; to: string; song: Song; start: number; end: number; sub: string; score: number };

const Score = ({ type, n, big = false }: { type: "moments" | "songs"; n: number; big?: boolean }) => (
	<span className={`rk-score num ${big ? "big" : ""}`} aria-label={type === "moments" ? `リアクション ${n}` : `切り抜き ${n}本`}>
		{type === "moments" ? <Zap size={big ? 15 : 13} aria-hidden="true" /> : <Scissors size={big ? 15 : 13} aria-hidden="true" />}
		{n}
	</span>
);

const RankingPage = () => {
	const [params, setParams] = useSearchParams();
	const periodParam = params.get("period");
	const period: Period = periodParam === "month" || periodParam === "all" ? periodParam : "week";
	const kindParam = params.get("kind");
	const kind: Kind | "all" = isKind(kindParam) ? kindParam : "all";
	const type = params.get("type") === "songs" ? "songs" : "moments";
	const blocked = blockedAuthors.use();
	// 「切り抜き・今週・すべて」はフィードの「今週の人気」と同じものなので、置き場も同じ
	const fetched = useCached<MomentRanking | SongRanking>(`rank:${type}:${period}:${kind}`, () =>
		(type === "moments" ? api.rankMoments(period, kind) : api.rankSongs(period, kind)).then((r) => {
			rememberSongs("moments" in r ? r.moments.map((m) => m.song) : r.songs.map((s) => s.song));
			return r;
		}),
	);
	const rows = useMemo((): Row[] | null => {
		const r = fetched.data;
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
	}, [fetched.data, blocked, period]);
	const periodLabel = PERIODS.find((p) => p.id === period)?.label ?? "";

	const setParam = (name: string, value: string | null) => {
		const next = new URLSearchParams(params);
		if (value === null) next.delete(name);
		else next.set(name, value);
		setParams(next, { replace: true });
	};

	const podium = rows?.slice(0, 3) ?? [];
	const rest = rows?.slice(3) ?? [];

	return (
		<div className="wrap stack">
			<div className="page-head" style={{ flexWrap: "wrap" }}>
				<div>
					<h1 className="page-title">{periodLabel}のランキング</h1>
					<div className="sub small">{type === "moments" ? "リアクションが多い切り抜き" : "切り抜きが多い曲"}</div>
				</div>
				<span className="sp-only">
					<SettingsButton />
				</span>
			</div>

			<div className="row" style={{ flexWrap: "wrap" }}>
				<div className="seg">
					{PERIODS.map((p) => (
						<button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setParam("period", p.id === "week" ? null : p.id)}>
							{p.label}
						</button>
					))}
				</div>
				<div className="seg">
					<button type="button" aria-pressed={type === "moments"} onClick={() => setParam("type", null)}>
						切り抜き
					</button>
					<button type="button" aria-pressed={type === "songs"} onClick={() => setParam("type", "songs")}>
						曲
					</button>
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
			{rows && rows.length === 0 && (
				<div className="empty">
					<EmptyArt size={110} />
					<p className="muted">{periodLabel}はまだありません。</p>
				</div>
			)}

			<div className="rank-grid">
				{podium.length > 0 && (
					<section className="podium" aria-label="上位3つ">
						{podium.map((r, i) => (
							<Link key={r.key} to={r.to} className={`podium-item p${i + 1} boom`} style={{ animationDelay: `${[0.1, 0, 0.2][i]}s` }}>
								<span className="podium-rank num">{i + 1}位</span>
								<Dial size={[200, 130, 116][i]} len={songLength(r.song)} start={r.start} end={r.end} art={r.song.artworkUrl} playing={i === 0} />
								<span className="title ellipsis" style={{ maxWidth: 200 }}>
									{r.song.title}
								</span>
								<span className="sub small">{r.sub}</span>
								<Score type={type} n={r.score} big={i === 0} />
							</Link>
						))}
					</section>
				)}

				{rest.length > 0 && (
					<section className="card" style={{ padding: "6px 20px" }}>
						<ol className="list boom-list">
							{rest.map((r, i) => (
								<li key={r.key}>
									<Link to={r.to} className="moment-row" style={{ color: "var(--ink)" }}>
										<span className="num sub" style={{ width: 26, textAlign: "center", fontSize: 18 }}>
											{i + 4}
										</span>
										<Dial size={48} len={songLength(r.song)} start={r.start} end={r.end} art={r.song.artworkUrl} playing={false} />
										<span style={{ flex: 1, minWidth: 0 }}>
											<span className="title ellipsis">{r.song.title}</span>
											<span className="sub small ellipsis" style={{ display: "block" }}>
												{type === "moments" ? `${r.song.artistName}・${r.sub}` : r.sub}
											</span>
										</span>
										<Score type={type} n={r.score} />
									</Link>
								</li>
							))}
						</ol>
					</section>
				)}
			</div>
		</div>
	);
};

export default RankingPage;
