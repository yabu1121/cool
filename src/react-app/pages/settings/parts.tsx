import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";

// 設定の行。左に色の四角に載せたアイコン、右に値と「>」
type RowProps = { icon: LucideIcon; label: ReactNode; value?: ReactNode; badge?: number; danger?: boolean };

const RowBody = ({ icon: I, label, value, badge, danger }: RowProps & { chevron: boolean }) => (
	<>
		<span className={`srow-icon ${danger ? "danger" : ""}`}>
			<I size={16} aria-hidden="true" />
		</span>
		<span className="srow-label">{label}</span>
		{badge !== undefined && badge > 0 && <span className="num count-badge">{badge}</span>}
		{value !== undefined && <span className="srow-value">{value}</span>}
	</>
);

export const RowLink = ({ to, end = false, ...p }: RowProps & { to: string; end?: boolean }) => (
	<NavLink to={to} end={end} className={({ isActive }) => `srow ${p.danger ? "danger" : ""} ${isActive ? "on" : ""}`}>
		<RowBody {...p} chevron />
		<ChevronRight className="srow-chevron" size={16} aria-hidden="true" />
	</NavLink>
);

export const RowOut = ({ href, ...p }: RowProps & { href: string }) => (
	<a href={href} target="_blank" rel="noopener noreferrer" className="srow">
		<RowBody {...p} chevron />
		<ChevronRight className="srow-chevron" size={16} aria-hidden="true" />
	</a>
);

export const RowPlain = ({ to, ...p }: RowProps & { to: string }) => (
	<Link to={to} className={`srow ${p.danger ? "danger" : ""}`}>
		<RowBody {...p} chevron />
		<ChevronRight className="srow-chevron" size={16} aria-hidden="true" />
	</Link>
);

export const RowButton = ({ onClick, ...p }: RowProps & { onClick: () => void }) => (
	<button type="button" className={`srow ${p.danger ? "danger" : ""}`} onClick={onClick}>
		<RowBody {...p} chevron={false} />
	</button>
);

export const RowStatic = ({ children, ...p }: RowProps & { children?: ReactNode }) => (
	<div className="srow">
		<RowBody {...p} chevron={false} />
		{children}
	</div>
);

export const Group = ({ title, children, note }: { title?: string; children: ReactNode; note?: ReactNode }) => (
	<section className="sgroup">
		{title && <h3 className="sgroup-title">{title}</h3>}
		<div className="sgroup-box">{children}</div>
		{note && <p className="sgroup-note">{note}</p>}
	</section>
);

export const PaneTitle = ({ children }: { children: ReactNode }) => <h2 className="pane-title">{children}</h2>;

// 顔。写真がなければ名前の1文字目
export const Face = ({ name, image, size }: { name: string; image?: string | null; size: number }) =>
	image ? (
		<img className="face" src={image} alt="" width={size} height={size} />
	) : (
		<span className="face num" style={{ width: size, height: size, fontSize: size * 0.4 }}>
			{name.slice(0, 1)}
		</span>
	);
