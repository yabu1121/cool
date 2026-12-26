import { EyeOff, Flag, Link2, Music, Share } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { siLine, siX } from "simple-icons";
import { momentPath, api, clipUrl, clock, kindOf, REPORT_REASONS, shareText, type Moment, type Song } from "../api";
import { track } from "../track";
import Sheet from "./Sheet";
import { blockedAuthors, reportedMoments } from "./store";

type Props = { moment: Moment; song: Song; open: boolean; onClose: () => void; wide: boolean };

// ロゴは商標なので Lucide にはない。X と LINE は simple-icons の公式の形
const Brand = ({ path, size = 22 }: { path: string; size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		<path fill="currentColor" d={path} />
	</svg>
);

// 切り抜きの「その他」：送る（X・LINE・リンク・その他）／曲のページを見る／報告する／この投稿者の切り抜きを出さない。
// スマホは下からのシート、PC は … の近くの小窓
const MomentActions = ({ moment, song, open, onClose, wide }: Props) => {
	const [mode, setMode] = useState<"menu" | "report">("menu");
	const [copied, setCopied] = useState(false);
	const reported = reportedMoments.use().includes(moment.id);
	const pop = useRef<HTMLDivElement>(null);
	const url = clipUrl(moment.id);
	const text = shareText(song, moment);

	// 閉じたら、次に開いたときは最初の中身から
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (!open) {
			setMode("menu");
			setCopied(false);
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

	const copy = async () => {
		track("share", { momentId: moment.id, detail: "copy" });
		await navigator.clipboard.writeText(`${text}\n${url}`).catch(() => undefined);
		setCopied(true);
	};
	const other = async () => {
		if (typeof navigator.share !== "function") return copy();
		track("share", { momentId: moment.id, detail: "native" });
		await navigator.share({ title: "cool", text, url }).catch(() => undefined);
	};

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
			<>
				<div className="ma-share">
					<a
						className="ma-brand x"
						href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() => track("share", { momentId: moment.id, detail: "x" })}
					>
						<span className="ma-circle">
							<Brand path={siX.path} size={20} />
						</span>
						X
					</a>
					<a
						className="ma-brand line"
						href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() => track("share", { momentId: moment.id, detail: "line" })}
					>
						<span className="ma-circle">
							<Brand path={siLine.path} size={26} />
						</span>
						LINE
					</a>
					<button type="button" className="ma-brand" onClick={copy}>
						<span className="ma-circle">
							<Link2 size={18} aria-hidden="true" />
						</span>
						{copied ? "コピーした" : "リンク"}
					</button>
					<button type="button" className="ma-brand" onClick={other}>
						<span className="ma-circle">
							<Share size={18} aria-hidden="true" />
						</span>
						その他
					</button>
				</div>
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
			</>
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
