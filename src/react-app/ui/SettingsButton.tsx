import { Settings } from "lucide-react";
import { NavLink } from "react-router";
import { authClient } from "../auth";
import { useUnread } from "./unread";

// 設定への入口。PC は左の帯のいちばん下（「設定」の字つき）、スマホは右上。未読のお知らせがあると赤い点
const SettingsButton = ({ labeled = false }: { labeled?: boolean }) => {
	const { data: session } = authClient.useSession();
	const unread = useUnread();
	const user = session?.user;
	const label = unread > 0 ? `設定（未読のお知らせ ${unread}件）` : "設定";
	return (
		<NavLink
			to="/settings"
			className={({ isActive }) => `settings-btn ${labeled ? "labeled" : ""} ${isActive ? "on" : ""}`}
			aria-label={labeled ? undefined : label}
		>
			<span className="settings-face">
				{user ? (
					user.image ? (
						<img src={user.image} alt="" width={32} height={32} />
					) : (
						<span className="num">{user.name.slice(0, 1)}</span>
					)
				) : (
					<Settings size={18} aria-hidden="true" />
				)}
				{unread > 0 && <span className="unread-dot" aria-hidden="true" />}
			</span>
			{labeled && <span>設定{unread > 0 && <span className="sr-only">（未読のお知らせ {unread}件）</span>}</span>}
		</NavLink>
	);
};

export default SettingsButton;
