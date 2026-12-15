import { ChartColumn, Megaphone } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, clock, REACTIONS, timeAgo, type Notice } from "../../api";
import { useCached } from "../../cache";
import { REACTION_ICONS } from "../../ui/reactionIcons";
import { setUnread } from "../../ui/unread";
import { PaneTitle } from "./parts";

type Filter = "all" | "you" | "admin";
const FILTERS: { id: Filter; label: string }[] = [
	{ id: "all", label: "すべて" },
	{ id: "you", label: "あなたへ" },
	{ id: "admin", label: "運営から" },
];

// 「3時間前」「昨日」「3日前」、1週間より前は「12月13日」
const when = (iso: string) => {
	const d = new Date(iso);
	const days = Math.floor((Date.now() - d.getTime()) / 86400000);
	if (days < 1) return timeAgo(iso);
	if (days < 2) return "昨日";
	if (days < 7) return `${days}日前`;
	return `${d.getMonth() + 1}月${d.getDate()}日`;
};

const topReaction = (n: Notice) => {
	const r = n.reactions;
	if (!r) return REACTIONS[0];
	return [...REACTIONS].sort((a, b) => r[b.id] - r[a.id])[0];
};

const Mark = ({ n }: { n: Notice }) => {
	if (n.kind === "admin")
		return (
			<span className="notice-mark admin">
				<Megaphone size={16} aria-hidden="true" />
			</span>
		);
	if (n.kind === "ranking")
		return (
			<span className="notice-mark rank">
				<ChartColumn size={16} aria-hidden="true" />
			</span>
		);
	const r = topReaction(n);
	const { icon: I, fill } = REACTION_ICONS[r.id];
	return (
		<span className="notice-mark" style={{ background: r.bg, color: r.fg }}>
			<I size={16} fill={fill ? "currentColor" : "none"} aria-hidden="true" />
		</span>
	);
};

// リアクションと順位は、太字にするところを分けて組み立てる（なければサーバーの1行）
const Title = ({ n }: { n: Notice }) => {
	const where = n.song && n.seconds !== undefined && n.endSeconds !== undefined ? `「${n.song.title}」${clock(n.seconds)}–${clock(n.endSeconds)}` : null;
	if (n.kind === "reaction" && where && n.reactions) {
		const total = REACTIONS.reduce((a, r) => a + (n.reactions?.[r.id] ?? 0), 0);
		const top = topReaction(n);
		return (
			<>
				{where} に <b className="notice-em">{top.label}</b> {total === 1 ? "が付きました" : `など ${total}つ 付きました`}
			</>
		);
	}
	if (n.kind === "ranking" && where && n.rank) {
		return (
			<>
				{where} が今週の <b className="notice-em">{n.rank}位</b> に入りました
			</>
		);
	}
	if (n.kind === "admin")
		return (
			<>
				<span className="admin-tag">運営</span>
				{n.title}
			</>
		);
	return <>{n.title}</>;
};

const NoticesPane = () => {
	const [filter, setFilter] = useState<Filter>("all");
	const [open, setOpen] = useState<number | null>(null);
	const fetched = useCached(`notices:${filter}`, () =>
		api.notices(filter).then((r) => {
			setUnread(r.unread);
			return r;
		}),
	);
	const items = fetched.data?.items ?? null;

	const markRead = async (ids?: number[]) => {
		if (!fetched.data) return;
		const hit = (n: Notice) => !ids || ids.includes(n.id);
		fetched.update({ ...fetched.data, items: fetched.data.items.map((n) => (hit(n) ? { ...n, read: true } : n)) });
		const r = await api.readNotices(ids).catch(() => null);
		if (r) setUnread(r.unread);
	};

	const row = (n: Notice) => {
		const body = (
			<>
				{!n.read && <span className="unread-dot blue" aria-label="未読" />}
				<Mark n={n} />
				<span className="notice-text">
					<span className="notice-title">
						<Title n={n} />
					</span>
					<span className="sub small">{when(n.createdAt)}</span>
					{n.kind === "admin" && open === n.id && n.body && <span className="notice-body">{n.body}</span>}
				</span>
			</>
		);
		// あなたへのものはその切り抜きへ。運営からのものは、その場で中身を開く
		return (
			<li key={n.id}>
				{n.momentId && n.kind !== "admin" ? (
					<Link to={`/c/${n.momentId}`} className="notice-row" onClick={() => !n.read && markRead([n.id])}>
						{body}
					</Link>
				) : (
					<button
						type="button"
						className="notice-row"
						aria-expanded={n.body ? open === n.id : undefined}
						onClick={() => {
							setOpen(open === n.id ? null : n.id);
							if (!n.read) markRead([n.id]);
						}}
					>
						{body}
					</button>
				)}
			</li>
		);
	};

	const fresh = items?.filter((n) => !n.read) ?? [];
	const seen = items?.filter((n) => n.read) ?? [];

	return (
		<div className="stack">
			<PaneTitle>お知らせ</PaneTitle>
			<div className="seg notice-filter" role="tablist" aria-label="お知らせの種類">
				{FILTERS.map((f) => (
					<button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}>
						{f.label}
					</button>
				))}
			</div>
			{fetched.error && <p className="error">{fetched.error}</p>}
			{!items && !fetched.error && <p className="muted">読み込み中…</p>}
			{items && items.length === 0 && <p className="muted">まだお知らせはありません。切り抜きにリアクションが付くと、ここに届きます。</p>}
			{fresh.length > 0 && (
				<section className="sgroup">
					<div className="row" style={{ justifyContent: "space-between" }}>
						<h3 className="sgroup-title">新しい</h3>
						<button type="button" className="text-btn" style={{ color: "var(--sky-deep)" }} onClick={() => markRead()}>
							全部読んだ
						</button>
					</div>
					<ul className="sgroup-box notice-list">{fresh.map(row)}</ul>
				</section>
			)}
			{seen.length > 0 && (
				<section className="sgroup">
					<h3 className="sgroup-title">前に見たもの</h3>
					<ul className="sgroup-box notice-list">{seen.map(row)}</ul>
				</section>
			)}
		</div>
	);
};

export default NoticesPane;
