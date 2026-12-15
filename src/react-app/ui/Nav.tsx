import { Link, NavLink } from "react-router";
import { Scissors } from "lucide-react";
import { NavIcon } from "./Icons";
import AccountButton from "./AccountButton";
import Logo from "./Logo";
import { NAV_ICONS } from "./navIcons";

const ITEMS = [
	{ to: "/", label: "フィード", icon: NAV_ICONS.feed, end: true },
	{ to: "/songs", label: "曲を探す", icon: NAV_ICONS.songs, end: true },
	{ to: "/ranking", label: "ランキング", icon: NAV_ICONS.rank, end: false },
	{ to: "/me", label: "コレクション", icon: NAV_ICONS.me, end: false },
];

const CutButton = () => (
	<Link to="/post" className="cut-btn" aria-label="切り抜く">
		<svg width="100%" height="100%" viewBox="0 0 84 84" aria-hidden="true">
			<circle cx="42" cy="42" r="36" fill="none" stroke="#2A323D" strokeWidth="1.6" strokeDasharray="2 5" strokeLinecap="round" />
		</svg>
		<span className="cut-label">
			<Scissors size={18} aria-hidden="true" />
			切り抜く
		</span>
	</Link>
);

const item = (i: (typeof ITEMS)[number]) => (
	<NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `navlink ${isActive ? "on" : ""}`}>
		<NavIcon d={i.icon} />
		{i.label}
	</NavLink>
);

export const BottomNav = () => (
	<nav className="bottomnav" aria-label="メニュー">
		{item(ITEMS[0])}
		{item(ITEMS[1])}
		<CutButton />
		{item(ITEMS[2])}
		{item(ITEMS[3])}
	</nav>
);

export const SideRail = () => (
	<aside className="rail">
		<Link to="/" aria-label="cool">
			<Logo size={24} />
		</Link>
		<CutButton />
		<nav aria-label="メニュー" className="stack" style={{ gap: 8, alignItems: "center" }}>
			{ITEMS.map(item)}
		</nav>
		<div className="stack" style={{ marginTop: "auto", alignItems: "center", gap: 8 }}>
			<AccountButton />
			<NavLink to="/settings" className="text-btn">
				その他
			</NavLink>
		</div>
	</aside>
);
