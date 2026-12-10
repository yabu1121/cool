import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { authClient } from "../auth";
import { tokens } from "../ui/tokens";

type Step = "form" | "confirm" | "deleting" | "done";

const REASONS = [
	{ id: "unused", label: "使わなくなった" },
	{ id: "confusing", label: "使い方が分かりにくい" },
	{ id: "missing", label: "欲しい機能がない" },
	{ id: "bugs", label: "不具合が多い" },
	{ id: "privacy", label: "プライバシーが気になる" },
	{ id: "other_service", label: "ほかのサービスを使う" },
	{ id: "recreate", label: "アカウントを作り直したい" },
	{ id: "other", label: "その他" },
] as const;

const DeleteAccountPage = () => {
	const { data: session, isPending } = authClient.useSession();
	const navigate = useNavigate();
	const [reasons, setReasons] = useState<string[]>([]);
	const [note, setNote] = useState("");
	const toggleReason = (id: string, on: boolean) => setReasons((cur) => (on ? [...cur, id] : cur.filter((r) => r !== id)));
	const other = reasons.includes("other");
	const [checked, setChecked] = useState(false);
	const [step, setStep] = useState<Step>("form");
	const [error, setError] = useState<string | null>(null);

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (checked) setStep("confirm");
	};

	const remove = async () => {
		setStep("deleting");
		setError(null);
		try {
			await api.deleteAccount(reasons, other ? note : "");
			tokens.clear();
			await authClient.signOut().catch(() => undefined);
			setStep("done");
		} catch (e) {
			setError((e as Error).message);
			setStep("confirm");
		}
	};

	if (step === "done") {
		return (
			<div className="wrap">
				<section className="card stack boom" style={{ maxWidth: 560, margin: "40px auto" }}>
					<h1 className="page-title">アカウントを削除しました</h1>
					<p className="muted" style={{ margin: 0 }}>
						これまでありがとうございました。
					</p>
					<button type="button" className="btn dark" style={{ alignSelf: "flex-start" }} onClick={() => navigate("/")}>
						フィードへ
					</button>
				</section>
			</div>
		);
	}

	if (isPending) return null;

	if (!session?.user) {
		return (
			<div className="wrap">
				<section className="card stack boom" style={{ maxWidth: 560, margin: "40px auto" }}>
					<h1 className="page-title">アカウントの削除</h1>
					<p className="muted" style={{ margin: 0 }}>
						削除するには、消したいアカウントでログインしてください。
					</p>
					<Link to="/settings#account" className="btn dark" style={{ alignSelf: "flex-start" }}>
						ログインする
					</Link>
				</section>
			</div>
		);
	}

	return (
		<div className="wrap">
			<section className="card stack boom" style={{ maxWidth: 560, margin: "40px auto" }}>
				<h1 className="page-title">アカウントの削除</h1>
				<p style={{ margin: 0 }}>
					<b>{session.user.name}</b>（{session.user.email}）のアカウントを削除します。
				</p>

				{step === "form" ? (
					<form className="stack" onSubmit={submit}>
						<div className="stack" style={{ gap: 6 }}>
							<h2 className="section-title">消えるもの</h2>
							<ul className="delete-list">
								<li>アカウントとログインの記録</li>
								<li>このアカウントで付けたリアクション</li>
								<li>このアカウントの切り抜き（ほかの人が付けたリアクションも一緒に消えます）</li>
							</ul>
							<p className="sub small" style={{ margin: 0 }}>
								削除すると元に戻せません。
							</p>
						</div>
						<fieldset className="stack reasons" style={{ gap: 8 }}>
							<legend className="section-title">消す理由（いくつでも、なくてもいい）</legend>
							{REASONS.map((r) => (
								<label key={r.id} className="consent" style={{ justifyContent: "flex-start", fontSize: 14 }}>
									<input type="checkbox" checked={reasons.includes(r.id)} onChange={(e) => toggleReason(r.id, e.target.checked)} />
									<span>{r.label}</span>
								</label>
							))}
							{other && (
								<label className="field">
									その他の理由
									<textarea className="textarea" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
								</label>
							)}
						</fieldset>
						<label className="consent" style={{ justifyContent: "flex-start" }}>
							<input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
							<span>上の内容を確認しました</span>
						</label>
						<div className="row" style={{ justifyContent: "space-between" }}>
							<Link to="/settings#account" className="text-btn">
								やめる
							</Link>
							<button type="submit" className="btn dark" disabled={!checked}>
								次へ
							</button>
						</div>
					</form>
				) : (
					<div className="stack" role="alertdialog" aria-labelledby="delete-confirm">
						<h2 id="delete-confirm" className="section-title">
							本当に削除しますか？
						</h2>
						<p className="muted" style={{ margin: 0 }}>
							アカウントと、切り抜き・リアクションがすべて消えます。元に戻せません。
						</p>
						{error && <p className="error">{error}</p>}
						<div className="row" style={{ justifyContent: "space-between" }}>
							<button type="button" className="text-btn" onClick={() => setStep("form")} disabled={step === "deleting"}>
								戻る
							</button>
							<button type="button" className="btn danger" onClick={remove} disabled={step === "deleting"}>
								{step === "deleting" ? "削除しています…" : "削除する"}
							</button>
						</div>
					</div>
				)}
			</section>
		</div>
	);
};

export default DeleteAccountPage;
