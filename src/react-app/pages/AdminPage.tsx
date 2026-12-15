import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, clock, kindOf, timeAgo, type Contact, type ReportItem } from "../api";
import { stopTracking } from "../track";
import AdminNotices from "./AdminNotices";

const TOKEN_KEY = "cool:admin";

const AdminPage = () => {
	const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? "");
	const [input, setInput] = useState("");
	const [items, setItems] = useState<ReportItem[] | null>(null);
	const [contacts, setContacts] = useState<Contact[]>([]);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(
		(t: string) =>
			Promise.all([api.adminReports(t), api.adminContacts(t)])
				.then(([r, cs]) => {
					setItems(r.items);
					setContacts(cs.items);
					setError(null);
				})
				.catch((e: Error) => {
					setItems(null);
					setError(e.message);
				}),
		[],
	);

	useEffect(() => {
		if (!token) return;
		// 管理する人の端末は、使われ方の記録に数えない
		stopTracking();
		void load(token);
	}, [token, load]);

	const signIn = (e: FormEvent) => {
		e.preventDefault();
		localStorage.setItem(TOKEN_KEY, input.trim());
		setToken(input.trim());
		setInput("");
	};

	const signOut = () => {
		localStorage.removeItem(TOKEN_KEY);
		setToken("");
		setItems(null);
	};

	const toggle = async (item: ReportItem) => {
		try {
			const { hidden } = await api.adminHide(token, item.id, !item.hidden);
			setItems((list) => list?.map((x) => (x.id === item.id ? { ...x, hidden } : x)) ?? null);
		} catch (e) {
			setError((e as Error).message);
		}
	};

	const markDone = async (c: Contact) => {
		try {
			const { done } = await api.adminContactDone(token, c.id, !c.done);
			setContacts((list) => list.map((x) => (x.id === c.id ? { ...x, done } : x)));
		} catch (e) {
			setError((e as Error).message);
		}
	};

	if (!token || (error && !items)) {
		return (
			<div className="wrap">
				<form className="card stack" style={{ maxWidth: 420 }} onSubmit={signIn}>
					<h1 className="page-title">管理</h1>
					<p className="muted" style={{ margin: 0 }}>
						.dev.vars の ADMIN_TOKEN を入れてください。このブラウザにだけ保存されます。
					</p>
					<input className="input" type="password" value={input} onChange={(e) => setInput(e.target.value)} placeholder="管理用の鍵" required />
					{error && <p className="error">{error}</p>}
					<button type="submit" className="btn dark" style={{ alignSelf: "flex-start" }}>
						開く
					</button>
				</form>
			</div>
		);
	}

	const open = items?.filter((i) => !i.hidden).length ?? 0;
	const unread = contacts.filter((c) => !c.done).length;

	return (
		<div className="wrap stack">
			<div className="page-head">
				<h1 className="page-title">管理</h1>
				<div className="row">
					<button type="button" className="btn small" onClick={() => load(token)}>
						更新
					</button>
					<button type="button" className="btn small" onClick={signOut}>
						鍵を消す
					</button>
				</div>
			</div>
			<p className="muted" style={{ margin: 0 }}>
				表示中で通報があるもの {open} 件・3件で自動的に非表示・未対応の問い合わせ {unread} 件
			</p>
			{error && <p className="error">{error}</p>}

			<section className="card">
				<h2 className="section-title">通報</h2>
				{items?.length === 0 && <p className="muted">通報はありません。</p>}
				<ul className="list">
					{items?.map((m) => (
						<li key={m.id} className="moment-row" style={{ alignItems: "flex-start", opacity: m.hidden ? 0.55 : 1 }}>
							<span className="num chip" style={{ background: m.reports >= 3 ? "var(--yellow)" : "var(--gray)" }}>
								{m.reports}
							</span>
							<div style={{ flex: 1, minWidth: 0 }}>
								<Link to={`/c/${m.id}`} className="title">
									{m.song.title}{" "}
									<span className="num">
										{clock(m.seconds)}–{clock(m.endSeconds)}
									</span>
								</Link>
								<div className="small">{kindOf(m.kind).label}</div>
								{m.body && <div style={{ fontWeight: 700 }}>{m.body}</div>}
								<div className="meta">
									<span>投稿 {timeAgo(m.createdAt)}</span>
									<span>最後の通報 {timeAgo(m.lastReportAt)}</span>
									<span>
										{Object.entries(m.reasons)
											.map(([r, n]) => `${r} ${n}`)
											.join("・")}
									</span>
								</div>
							</div>
							<button type="button" className={`btn small ${m.hidden ? "" : "dark"}`} onClick={() => toggle(m)}>
								{m.hidden ? "非表示中・戻す" : "非表示にする"}
							</button>
						</li>
					))}
				</ul>
			</section>

			<section className="card">
				<h2 className="section-title">問い合わせ</h2>
				{contacts.length === 0 && <p className="muted">問い合わせはありません。</p>}
				<ul className="list">
					{contacts.map((c) => (
						<li key={c.id} className="moment-row" style={{ alignItems: "flex-start", opacity: c.done ? 0.55 : 1 }}>
							<div style={{ flex: 1, minWidth: 0 }}>
								<div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
								<div className="meta">
									<span>{timeAgo(c.createdAt)}</span>
									{c.replyTo && <span>連絡先：{c.replyTo}</span>}
								</div>
							</div>
							<button type="button" className={`btn small ${c.done ? "" : "dark"}`} onClick={() => markDone(c)}>
								{c.done ? "対応済み・戻す" : "対応済みにする"}
							</button>
						</li>
					))}
				</ul>
			</section>
			<AdminNotices token={token} />
		</div>
	);
};

export default AdminPage;
