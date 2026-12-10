import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, clock, KINDS, kindOf, songLength, type Kind, type SongSummary } from "../api";
import SongSearch from "../SongSearch";
import Dial from "../ui/Dial";

const isKind = (v: string | null): v is Kind => KINDS.some((k) => k.id === v);

const ExplorePage = () => {
	const [params, setParams] = useSearchParams();
	const sort = params.get("sort") === "popular" ? "popular" : "new";
	const kindParam = params.get("kind");
	const kind = isKind(kindParam) ? kindParam : undefined;
	const key = `${sort}:${kind ?? ""}`;
	const [loaded, setLoaded] = useState<{ key: string; songs: SongSummary[] | null; error: string | null }>({ key: "", songs: null, error: null });
	const [all, setAll] = useState<SongSummary[] | null>(null);

	useEffect(() => {
		let on = true;
		api
			.songs(sort, kind)
			.then((r) => on && setLoaded({ key, songs: r.songs, error: null }))
			.catch((e: Error) => on && setLoaded({ key, songs: null, error: e.message }));
		return () => {
			on = false;
		};
	}, [key, sort, kind]);

	useEffect(() => {
		api
			.songs("popular")
			.then((r) => setAll(r.songs))
			.catch(() => setAll([]));
	}, []);

	const list = loaded.key === key ? loaded.songs : null;
	const bubbles = useMemo(() => {
		const totals = new Map<Kind, number>();
		for (const s of all ?? []) for (const [k, n] of Object.entries(s.kinds)) totals.set(k as Kind, (totals.get(k as Kind) ?? 0) + (n ?? 0));
		const max = Math.max(1, ...totals.values());
		return KINDS.map((k) => ({ ...k, n: totals.get(k.id) ?? 0, d: Math.round(Math.max(k.label.length * 14 + 20, 64) + ((totals.get(k.id) ?? 0) / max) * 56) }));
	}, [all]);

	const setParam = (name: string, value: string | null) => {
		const next = new URLSearchParams(params);
		if (value === null) next.delete(name);
		else next.set(name, value);
		setParams(next, { replace: true });
	};

	return (
		<div className="wrap stack">
			<div className="page-head">
				<h1 className="page-title">曲を探す</h1>
			</div>
			<SongSearch placeholder="曲名・アーティスト名" />

			<div className="bubbles boom-list" role="group" aria-label="種類で絞る">
				{bubbles.map((b) => (
					<button
						key={b.id}
						type="button"
						className="bubble"
						aria-pressed={kind === b.id}
						style={{ width: b.d, height: b.d, fontSize: b.d > 100 ? 15 : 13, whiteSpace: "nowrap" }}
						onClick={() => setParam("kind", kind === b.id ? null : b.id)}
					>
						{b.label}
						<span className="num small sub">{b.n}</span>
					</button>
				))}
			</div>

			<section className="card boom">
				<div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
					<h2 className="section-title">{kind ? `${kindOf(kind).label}の曲` : "すべての曲"}</h2>
					<div className="seg" style={{ background: "var(--gray)" }}>
						<button type="button" aria-pressed={sort === "new"} onClick={() => setParam("sort", null)}>
							新しい順
						</button>
						<button type="button" aria-pressed={sort === "popular"} onClick={() => setParam("sort", "popular")}>
							多い順
						</button>
					</div>
				</div>
				{loaded.error && loaded.key === key && <p className="error">{loaded.error}</p>}
				{!list && <p className="muted">読み込み中…</p>}
				{list && list.length === 0 && <p className="muted">まだ切り抜かれた曲がありません。</p>}
				<ul className="list song-list boom-list" style={{ marginTop: 6 }}>
					{list?.map(({ song, total, kinds, top, marks }) => (
						<li key={song.id}>
							<Link to={`/songs/${song.id}`} className="moment-row" style={{ color: "var(--ink)" }}>
								<Dial
									size={68}
									len={songLength(song)}
									start={top.seconds}
									end={top.endSeconds}
									others={marks.map((m) => [m.seconds, m.endSeconds] as [number, number])}
									art={song.artworkUrl}
									playing={false}
								/>
								<span style={{ flex: 1, minWidth: 0 }}>
									<span className="title ellipsis">{song.title}</span>
									<span className="sub small" style={{ display: "block" }}>
										{song.artistName}・切り抜き {total}
									</span>
									<span className="small" style={{ display: "block", fontWeight: 700, color: "var(--sky-deep)" }}>
										{KINDS.filter((k) => kinds[k.id])
											.map((k) => `${k.label} ${kinds[k.id]}`)
											.join("・")}
									</span>
								</span>
								<span className="num">{clock(top.seconds)}</span>
							</Link>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
};

export default ExplorePage;
