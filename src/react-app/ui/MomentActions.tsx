import { EyeOff, Flag, Music } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { momentPath, api, clock, kindOf, REPORT_REASONS, type Moment, type Song } from "../api";
import Sheet from "./Sheet";
import { blockedAuthors, reportedMoments } from "./store";

type Props = { moment: Moment; song: Song; open: boolean; onClose: () => void; wide: boolean };

// 切り抜きの「その他」：曲のページを見る／報告する／この投稿者の切り抜きを出さない。
// スマホは下からのシート、PC は … の近くの小窓
const MomentActions = ({ moment, song, open, onClose, wide }: Props) => {
	const [mode, setMode] = useState<"menu" | "report">("menu");
	const reported = reportedMoments.use().includes(moment.id);
	const pop = useRef<HTMLDivElement>(null);

	// 閉じたら、次に開いたときは最初の中身から
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (!open) {
			setMode("menu");
		}
	}

	// PC の小窓は、外を押すか Esc で閉じる
	useEffect(() => {
		if (!open || !wide) return;
		const close = (e: PointerEvent) => {
			if (!pop.current?.contains(e.target as Node)) onClose();
		};
		const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", esc);
		};
	}, [open, wide, onClose]);

	const body =
		mode === "report" ? (
			<div className="ma-list" role="group" aria-label="報告の理由">
				{REPORT_REASONS.map((r) => (
					<button
						key={r}
						type="button"
						className="ma-item"
						onClick={async () => {
							await api.report(moment.id, r).catch(() => undefined);
							reportedMoments.add(moment.id);
							setMode("menu");
						}}
					>
						{r}
					</button>
				))}
				<button type="button" className="ma-item sub" onClick={() => setMode("menu")}>
					やめる
				</button>
			</div>
		) : (
			<div className="ma-list">
				<Link to={momentPath(song.id, moment.seconds, moment.endSeconds, moment.youtubeId)} state={{ song }} className="ma-item">
					<Music size={18} aria-hidden="true" />
					<span>曲のページを見る</span>
				</Link>
				<button type="button" className="ma-item" disabled={reported} onClick={() => setMode("report")}>
					<Flag size={18} aria-hidden="true" />
					<span>
						{reported ? "報告しました" : "報告する"}
						<small>嫌がらせ・関係ない動画など</small>
					</span>
				</button>
				{moment.authorKey && (
					<button
						type="button"
						className="ma-item danger"
						onClick={() => {
							if (moment.authorKey) blockedAuthors.add(moment.authorKey);
							onClose();
						}}
					>
						<EyeOff size={18} aria-hidden="true" />
						<span>
							この投稿者の切り抜きを出さない
							<small>相手には知らされません。設定から戻せます</small>
						</span>
					</button>
				)}
			</div>
		);

	const head = (
		<div className="ma-head">
			{song.artworkUrl ? <img src={song.artworkUrl} alt="" width={44} height={44} /> : <span className="ma-art" />}
			<div style={{ minWidth: 0 }}>
				<div className="ma-title ellipsis">
					{song.title}{" "}
					<span className="num">
						{clock(moment.seconds)} – {clock(moment.endSeconds)}
					</span>
				</div>
				<div className="sub small ellipsis">
					{song.artistName}・{kindOf(moment.kind).label}
				</div>
			</div>
		</div>
	);

	if (!wide) {
		return (
			<Sheet open={open} onClose={onClose} label="切り抜きのその他" className="ma-sheet">
				{head}
				{body}
			</Sheet>
		);
	}
	if (!open) return null;
	return (
		<div ref={pop} className="ma-pop" role="dialog" aria-label="切り抜きのその他">
			{head}
			{body}
		</div>
	);
};

export default MomentActions;
