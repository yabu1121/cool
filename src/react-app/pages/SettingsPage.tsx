import { Bell, ChevronLeft, ChevronRight, CircleQuestionMark, Copyright, EyeOff, FileText, Mail, Megaphone, Shield, Sparkles, SquarePlay } from "lucide-react";
import { Link, Outlet, useMatch } from "react-router";
import { authClient } from "../auth";
import { Face, Group, RowLink, RowPlain } from "./settings/parts";
import { useProvider } from "./settings/provider";
import { autoNext, blockedAuthors } from "../ui/store";
import { useUnread } from "../ui/unread";

// 設定。PC は左に一覧、右に中身の2列。スマホは一覧から奥へ進む（中身のときは一覧を隠す）
const SettingsPage = () => {
	const atList = useMatch("/settings") !== null;
	const { data: session } = authClient.useSession();
	const user = session?.user;
	const provider = useProvider(user?.id);
	const unread = useUnread();
	const blocked = blockedAuthors.use();
	const advance = autoNext.use();

	return (
		<div className={`wrap settings ${atList ? "at-list" : "at-pane"}`}>
			<div className="settings-top">
				{atList ? (
					<Link to="/" className="back-link sp-only">
						<ChevronLeft size={18} aria-hidden="true" />
						フィード
					</Link>
				) : (
					<Link to="/settings" className="back-link sp-only">
						<ChevronLeft size={18} aria-hidden="true" />
						設定
					</Link>
				)}
				<h1 className="page-title settings-title">設定</h1>
			</div>

			<div className="settings-grid">
				<nav className="settings-list" aria-label="設定の一覧">
					<Link to="/settings/account" className="profile-card">
						{user ? (
							<>
								<Face name={user.name} image={user.image} size={44} />
								<span className="profile-text">
									<span className="title ellipsis">{user.name}</span>
									<span className="sub small">{provider ? `${provider} でサインイン中` : "ログイン中"}</span>
								</span>
							</>
						) : (
							<span className="profile-text">
								<span className="title">ログイン</span>
								<span className="sub small">別の端末でも、自分の切り抜きとコレクションが見られます</span>
							</span>
						)}
						<ChevronRight className="srow-chevron" size={16} aria-hidden="true" />
					</Link>

					<Group>
						<RowLink to="/settings/notices" icon={Bell} label="お知らせ" badge={unread} />
						<RowLink to="/settings/notify" icon={Megaphone} label="通知" value="アプリだけ" />
					</Group>
					<Group>
						<RowLink to="/settings/play" icon={SquarePlay} label="再生" value={advance ? "自動送り" : "くり返す"} />
						<RowLink to="/settings/hidden" icon={EyeOff} label="見えなくした人" value={`${blocked.length}人`} />
					</Group>
					<Group title="サポート">
						<RowLink to="/settings/help" icon={CircleQuestionMark} label="使い方" />
						<RowLink to="/settings/contact" icon={Mail} label="問い合わせ" />
					</Group>
					<Group title="cool について">
						<RowLink to="/settings/releases" icon={Sparkles} label="新しくなったこと" />
						<RowPlain to="/terms" icon={FileText} label="利用規約" />
						<RowPlain to="/privacy" icon={Shield} label="プライバシーポリシー" />
						<RowLink to="/settings/licenses" icon={Copyright} label="ライセンスとほかの規約" />
					</Group>
				</nav>

				<div className="settings-pane">
					<Outlet />
				</div>
			</div>
		</div>
	);
};

export default SettingsPage;
