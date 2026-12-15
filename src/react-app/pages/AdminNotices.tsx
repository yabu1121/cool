import { useEffect, useState, type FormEvent } from "react";
import { api, timeAgo, type Notice } from "../api";

// 管理：運営からのお知らせを書く・消す、新しくなったことを出す（出すと運営からにも1件流れる）
const AdminNotices = ({ token }: { token: string }) => {
	const [items, setItems] = useState<Notice[]>([]);
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [version, setVersion] = useState("");
	const [relTitle, setRelTitle] = useState("");
	const [relItems, setRelItems] = useState("");
	const [message, setMessage] = useState<string | null>(null);

	const load = () =>
		api
			.adminNotices(token)
			.then((r) => setItems(r.items))
			.catch((e: Error) => setMessage(e.message));

	useEffect(() => {
		void load();
		// oxlint-disable-next-line react/exhaustive-deps -- 鍵が変わったときだけ読み直す
	}, [token]);

	const post = async (e: FormEvent) => {
		e.preventDefault();
		try {
			await api.adminPostNotice(token, title, body);
			setTitle("");
			setBody("");
			setMessage("お知らせを出しました");
			void load();
		} catch (err) {
			setMessage((err as Error).message);
		}
	};

	const release = async (e: FormEvent) => {
		e.preventDefault();
		const lines = relItems
			.split("\n")
			.map((l) => l.replace(/^[・\-*]\s*/, "").trim())
			.filter(Boolean);
		try {
			await api.adminPostRelease(token, version, relTitle, lines);
			setVersion("");
			setRelTitle("");
			setRelItems("");
			setMessage(`新しくなったこと ${version} を出しました`);
			void load();
		} catch (err) {
			setMessage((err as Error).message);
		}
	};

	const remove = async (n: Notice) => {
		try {
			await api.adminDeleteNotice(token, n.id);
			setItems((list) => list.filter((x) => x.id !== n.id));
		} catch (err) {
			setMessage((err as Error).message);
		}
	};

	return (
		<>
			{message && (
				<p className="muted" role="status" style={{ margin: 0 }}>
					{message}
				</p>
			)}
			<section className="card stack">
				<h2 className="section-title">運営からのお知らせ</h2>
				<form className="stack" onSubmit={post}>
					<label className="field">
						題（通知とお知らせの1行に出る）
						<input className="input" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} required />
					</label>
					<label className="field">
						本文（開いたときに出る。なくてもいい）
						<textarea className="textarea" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
					</label>
					<button type="submit" className="btn dark small" style={{ alignSelf: "flex-start" }}>
						全員に出す
					</button>
				</form>
				<ul className="list">
					{items.map((n) => (
						<li key={n.id} className="moment-row" style={{ alignItems: "flex-start" }}>
							<div style={{ flex: 1, minWidth: 0 }}>
								<div className="title">{n.title}</div>
								{n.body && <div style={{ whiteSpace: "pre-wrap" }}>{n.body}</div>}
								<div className="meta">
									<span>{timeAgo(n.createdAt)}</span>
								</div>
							</div>
							<button type="button" className="btn small" onClick={() => remove(n)}>
								消す
							</button>
						</li>
					))}
				</ul>
			</section>

			<section className="card stack">
				<h2 className="section-title">新しくなったこと</h2>
				<form className="stack" onSubmit={release}>
					<div className="row" style={{ flexWrap: "wrap" }}>
						<label className="field" style={{ width: 120 }}>
							版
							<input className="input" placeholder="0.2" value={version} onChange={(e) => setVersion(e.target.value)} required />
						</label>
						<label className="field" style={{ flex: 1, minWidth: 200 }}>
							題
							<input className="input" maxLength={100} value={relTitle} onChange={(e) => setRelTitle(e.target.value)} required />
						</label>
					</div>
					<label className="field">
						変わったこと（1行に1つ）
						<textarea className="textarea" rows={5} value={relItems} onChange={(e) => setRelItems(e.target.value)} required />
					</label>
					<button type="submit" className="btn dark small" style={{ alignSelf: "flex-start" }}>
						出す（運営からにも流れます）
					</button>
				</form>
			</section>
		</>
	);
};

export default AdminNotices;
