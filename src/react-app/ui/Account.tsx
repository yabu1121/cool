import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { authClient } from "../auth";
import LoginButtons from "./LoginButtons";
import { whenText } from "./when";

type Props = { compact?: boolean };

const Account = ({ compact = false }: Props) => {
	const { data: session, isPending } = authClient.useSession();
	const [busy, setBusy] = useState(false);
	const [deletion, setDeletion] = useState<{ purgeAt: string } | null>(null);
	const userId = session?.user?.id;

	useEffect(() => {
		if (!userId) return;
		api
			.me()
			.then((m) => setDeletion(m.deletion))
			.catch(() => undefined);
	}, [userId]);

	const cancelDelete = async () => {
		setBusy(true);
		await api.cancelDelete().catch(() => undefined);
		setDeletion(null);
		setBusy(false);
	};

	if (isPending) return null;

	if (session?.user && deletion) {
		const notice = (
			<div className="stack" style={{ gap: 8 }}>
				<div>
					<div className="title" style={{ fontSize: 16 }}>
						<span style={{ whiteSpace: "nowrap" }}>{whenText(deletion.purgeAt)}</span>に削除されます
					</div>
					<div className="sub small">取り消すと、切り抜きもまた見えるようになります</div>
				</div>
				<div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
					<button type="button" className="btn dark small" disabled={busy} onClick={cancelDelete}>
						削除を取り消す
					</button>
					{!compact && (
						<button type="button" className="text-btn sub small" onClick={() => authClient.signOut()}>
							ログアウト
						</button>
					)}
				</div>
			</div>
		);
		if (compact) return <div className="card login-banner">{notice}</div>;
		return (
			<div className="stack" style={{ gap: 14 }}>
				<div className="row" style={{ minWidth: 0 }}>
					{session.user.image && <img src={session.user.image} alt="" width={40} height={40} style={{ borderRadius: "50%" }} />}
					<div style={{ minWidth: 0 }}>
						<div className="title ellipsis">{session.user.name}</div>
						<div className="sub small ellipsis">{session.user.email}</div>
					</div>
				</div>
				{notice}
			</div>
		);
	}

	if (session?.user) {
		if (compact) return null;
		return (
			<div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
				<div className="row" style={{ minWidth: 0 }}>
					{session.user.image && <img src={session.user.image} alt="" width={40} height={40} style={{ borderRadius: "50%" }} />}
					<div style={{ minWidth: 0 }}>
						<div className="title ellipsis">{session.user.name}</div>
						<div className="sub small ellipsis">{session.user.email}</div>
					</div>
				</div>
				<div className="row" style={{ gap: 12 }}>
					<Link to="/settings/delete" className="text-btn sub small">
						アカウントを削除
					</Link>
					<button type="button" className="btn small" onClick={() => authClient.signOut()}>
						ログアウト
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className={compact ? "card row login-banner" : "stack"} style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
			<p className="muted" style={{ margin: 0 }}>
				ログインすると、別の端末でもコレクションが見られます。
			</p>
			<LoginButtons />
		</div>
	);
};

export default Account;
