import { LayoutGrid, LogOut, Scissors, Trash2, User } from "lucide-react";
import { useState } from "react";
import { api, type Me } from "../../api";
import { authClient } from "../../auth";
import { useCached } from "../../cache";
import { loadMe } from "../../reactions";
import LoginButtons from "../../ui/LoginButtons";
import { whenText } from "../../ui/when";
import { Face, Group, PaneTitle, RowButton, RowPlain, RowStatic } from "./parts";
import { useProvider } from "./provider";

const AccountPane = () => {
	const { data: session, isPending } = authClient.useSession();
	const user = session?.user;
	const provider = useProvider(user?.id);
	const me = useCached<Me>("me", loadMe);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const deletion = user ? me.data?.deletion : null;

	const cancelDelete = async () => {
		setBusy(true);
		setError(null);
		try {
			await api.cancelDelete();
			if (me.data) me.update({ ...me.data, deletion: null });
		} catch (e) {
			// 取り消せていないのに消すと、気づかないまま3日後に削除される
			setError(e instanceof Error ? e.message : "取り消せませんでした");
		}
		setBusy(false);
	};

	if (isPending) return <PaneTitle>アカウント</PaneTitle>;

	if (!user) {
		return (
			<div className="stack">
				<PaneTitle>アカウント</PaneTitle>
				<section className="card stack">
					<p style={{ margin: 0, fontWeight: 700 }}>ログインしなくても使えます</p>
					<p className="muted" style={{ margin: 0 }}>
						ログインすると、別の端末でも自分の切り抜きとコレクションが見られます。
					</p>
					<LoginButtons />
				</section>
			</div>
		);
	}

	return (
		<div className="stack">
			<PaneTitle>アカウント</PaneTitle>
			<section className="card row" style={{ gap: 14 }}>
				<Face name={user.name} image={user.image} size={56} />
				<div style={{ minWidth: 0 }}>
					<div className="title ellipsis" style={{ fontSize: 18 }}>
						{user.name}
					</div>
					<div className="sub small ellipsis">{user.email}</div>
				</div>
			</section>

			{deletion && (
				<section className="card stack" style={{ gap: 8 }}>
					<div className="title" style={{ fontSize: 16 }}>
						<span style={{ whiteSpace: "nowrap" }}>{whenText(deletion.purgeAt)}</span>に削除されます
					</div>
					<div className="sub small">取り消すと、切り抜きもまた見えるようになります</div>
					<button type="button" className="btn dark small" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={cancelDelete}>
						削除を取り消す
					</button>
					{error && (
						<p className="error" role="alert" style={{ margin: 0 }}>
							{error}
						</p>
					)}
				</section>
			)}

			<Group>
				<RowStatic icon={User} label="ログイン方法" value={provider ?? ""} />
				<RowButton icon={LogOut} label="ログアウト" onClick={() => authClient.signOut()} />
			</Group>

			<Group title="このアカウントのもの">
				<RowPlain to="/me?tab=mine" icon={Scissors} label="切り抜いた" value={me.data ? `${me.data.mine.length}件` : ""} />
				<RowPlain to="/me" icon={LayoutGrid} label="反応した" value={me.data ? `${me.data.reacted.length}件` : ""} />
			</Group>

			{!deletion && (
				<Group note="3日後にすべて消えます。それまでは同じアカウントでログインすれば取り消せます。">
					<RowPlain to="/settings/delete" icon={Trash2} label="アカウントを削除" danger />
				</Group>
			)}
		</div>
	);
};

export default AccountPane;
