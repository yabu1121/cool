import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, clock, KINDS, kindOf, REACTIONS, songLength, type Me, type MeMoment, type Reaction } from "../api";
import { useCached } from "../cache";
import Dial from "../ui/Dial";
import { More } from "../ui/Icons";
import Account from "../ui/Account";
import AccountButton from "../ui/AccountButton";
import MomentMenu from "../ui/MomentMenu";
import { tokens } from "../ui/tokens";
import EmptyArt from "../ui/EmptyArt";

type Tab = "reacted" | "mine";

type Shelf = { song: MeMoment["song"]; moments: MeMoment[] };

const monthKey = (iso: string) => {
	const d = new Date(iso);
	return `${d.getFullYear()}-${d.getMonth() + 1}`;
};

const CollectionPage = () => {
	const [params] = useSearchParams();
	const [tab, setTab] = useState<Tab>(params.get("tab") === "mine" ? "mine" : "reacted");
	const fetched = useCached<Me>("me", api.me);
	const me = fetched.data ?? null;
	const error = fetched.error;
	const [selected, setSelected] = useState<string | null>(null);
	const myTokens = tokens.use();

	const list = useMemo(() => (me ? (tab === "reacted" ? me.reacted : me.mine) : []), [me, tab]);

	const months = useMemo(() => {
		const groups = new Map<string, { label: string; shelves: Map<string, Shelf> }>();
		for (const m of list) {
			const when = m.at ?? m.createdAt;
			const k = monthKey(when);
			const g = groups.get(k) ?? { label: `${new Date(when).getMonth() + 1}月`, shelves: new Map() };
			const s = g.shelves.get(m.song.id) ?? { song: m.song, moments: [] };
			s.moments.push(m);
			g.shelves.set(m.song.id, s);
			groups.set(k, g);
		}
		return [...groups.entries()].map(([key, g]) => ({ key, label: g.label, shelves: [...g.shelves.values()] }));
	}, [list]);

	const [now] = useState(() => new Date());
	const summary = useMemo(() => {
		if (!me) return null;
		const thisMonth = monthKey(now.toISOString());
		const reacted = me.reacted.filter((m) => monthKey(m.at ?? m.createdAt) === thisMonth);
		const mine = me.mine.filter((m) => monthKey(m.createdAt) === thisMonth);
		const kindCount = new Map<string, number>();
		for (const m of reacted) kindCount.set(m.kind, (kindCount.get(m.kind) ?? 0) + 1);
		const topKind = [...kindCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
		const rx = new Map<Reaction, number>();
		for (const m of reacted) for (const k of m.kinds ?? []) rx.set(k, (rx.get(k) ?? 0) + 1);
		const rxTotal = [...rx.values()].reduce((a, b) => a + b, 0);
		return { reacted: reacted.length, mine: mine.length, topKind: topKind ? kindOf(topKind).label : "—", rx, rxTotal };
	}, [me, now]);

	const sel = useMemo(() => {
		for (const mo of months) for (const s of mo.shelves) if (`${mo.key}:${s.song.id}` === selected) return s;
		return null;
	}, [months, selected]);

	return (
		<div className="wrap stack">
			<div className="page-head">
				<h1 className="page-title">コレクション</h1>
				<div className="row" style={{ gap: 8 }}>
					<AccountButton />
					<Link to="/settings" className="icon-btn" aria-label="その他">
						<More />
					</Link>
				</div>
			</div>

			<Account compact />

			<div className="collection-grid">
				<aside className="stack">
					{summary && (
						<section className="card boom" aria-label="今月">
							<h2 className="section-title">{now.getMonth() + 1}月</h2>
							<div className="stats">
								<div>
									<div className="num" style={{ fontSize: 34, lineHeight: 1.1 }}>
										{summary.reacted}
									</div>
									<div className="sub small">反応した</div>
								</div>
								<div>
									<div className="num" style={{ fontSize: 34, lineHeight: 1.1 }}>
										{summary.mine}
									</div>
									<div className="sub small">切り抜いた</div>
								</div>
								<div>
									<div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.7 }}>{summary.topKind}</div>
									<div className="sub small">多かった種類</div>
								</div>
							</div>
							{summary.rxTotal > 0 && (
								<div className="rx-meter" role="img" aria-label={REACTIONS.map((r) => `${r.label} ${summary.rx.get(r.id) ?? 0}`).join("、")}>
									{REACTIONS.map((r) => (
										<span key={r.id} style={{ width: `${((summary.rx.get(r.id) ?? 0) / summary.rxTotal) * 100}%`, background: r.bg }} />
									))}
								</div>
							)}
						</section>
					)}

					{sel && (
						<section className="card stack boom" style={{ alignItems: "center", textAlign: "center" }} aria-live="polite">
							<Dial
								size={170}
								len={songLength(sel.song)}
								start={sel.moments[0].seconds}
								end={sel.moments[0].endSeconds}
								others={sel.moments.slice(1).map((m) => [m.seconds, m.endSeconds] as [number, number])}
								art={sel.song.artworkUrl}
							/>
							<div>
								<div className="title">{sel.song.title}</div>
								<div className="sub small">
									{sel.song.artistName}・{sel.moments.length}件
								</div>
							</div>
							{sel.moments[0].body && <p style={{ margin: 0, fontWeight: 700 }}>「{sel.moments[0].body}」</p>}
							<div className="row">
								<Link to={`/c/${sel.moments[0].id}`} className="btn dark small">
									{clock(sel.moments[0].seconds)} から聴く
								</Link>
								<button type="button" className="btn small" onClick={() => setSelected(null)}>
									閉じる
								</button>
								{(myTokens[sel.moments[0].id] || (tab === "mine" && me?.user)) && (
									<MomentMenu
										moment={sel.moments[0]}
										song={sel.song}
										mine
										onDelete={async () => {
											const m = sel.moments[0];
											await api.remove(m.id, myTokens[m.id]);
											tokens.remove(m.id);
											setSelected(null);
											if (me) fetched.update({ ...me, reacted: me.reacted.filter((x) => x.id !== m.id), mine: me.mine.filter((x) => x.id !== m.id) });
										}}
									/>
								)}
							</div>
						</section>
					)}
				</aside>

				<div className="stack" style={{ gap: 22 }}>
					<div className="seg" role="tablist" aria-label="表示" style={{ alignSelf: "flex-start" }}>
						<button
							type="button"
							role="tab"
							aria-selected={tab === "reacted"}
							onClick={() => {
								setTab("reacted");
								setSelected(null);
							}}
						>
							反応した
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={tab === "mine"}
							onClick={() => {
								setTab("mine");
								setSelected(null);
							}}
						>
							切り抜いた
						</button>
					</div>
					{error && <p className="error">{error}</p>}
					{!me && !error && <p className="muted">読み込み中…</p>}
					{me && months.length === 0 && (
						<div className="empty">
							<EmptyArt size={110} />
							<p className="muted">{tab === "reacted" ? "リアクションした切り抜きがここに並びます。" : "切り抜いた曲がここに並びます。"}</p>
						</div>
					)}
					{months.map((mo) => (
						<section key={mo.key} className="stack" style={{ gap: 10 }}>
							<h2 className="num" style={{ margin: "0 4px", fontSize: 20 }}>
								{mo.label}
							</h2>
							<div className="shelf boom-list">
								{mo.shelves.map((s) => {
									const id = `${mo.key}:${s.song.id}`;
									return (
										<button
											key={id}
											type="button"
											className="jacket"
											aria-pressed={selected === id}
											aria-label={`${s.song.title} ${s.moments.length}件`}
											onClick={() => setSelected(selected === id ? null : id)}
										>
											{s.song.artworkUrl ? (
												<img src={s.song.artworkUrl.replace("300x300", "600x600")} alt="" />
											) : (
												<span className="jacket-empty">{s.song.title}</span>
											)}
											<span className={`badge num ${s.moments.length >= 3 ? "hot" : ""}`}>{s.moments.length}</span>
										</button>
									);
								})}
							</div>
						</section>
					))}
					{me && tab === "mine" && me.mine.length > 0 && (
						<p className="sub small">
							種類：
							{KINDS.filter((k) => me.mine.some((m) => m.kind === k.id))
								.map((k) => k.label)
								.join("・")}
						</p>
					)}
				</div>
			</div>
		</div>
	);
};

export default CollectionPage;
