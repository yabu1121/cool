import { useState } from "react";
import { track } from "../track";
import { api, clipUrl, clock, REPORT_REASONS, shareText, type Moment, type Song } from "../api";
import { More } from "./Icons";
import { blockedAuthors, reportedMoments } from "./store";

type Props = { moment: Moment; song: Song; mine?: boolean; onDelete?: () => Promise<void> };

const MomentMenu = ({ moment, song, mine = false, onDelete }: Props) => {
	const [mode, setMode] = useState<"closed" | "menu" | "report" | "block" | "delete">("closed");
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState(false);
	const reported = reportedMoments.use().includes(moment.id);
	const url = clipUrl(moment.id);
	const text = `${song.title} / ${song.artistName} の ${clock(moment.seconds)}`;
	const [tagged] = useState(() => shareText(song, moment));

	if (mode === "closed") {
		return (
			<button type="button" className="icon-btn" style={{ background: "none" }} aria-label="その他" onClick={() => setMode("menu")}>
				<More />
			</button>
		);
	}

	if (mode === "report") {
		return (
			<span className="menu-pop">
				{REPORT_REASONS.map((r) => (
					<button
						key={r}
						type="button"
						onClick={async () => {
							await api.report(moment.id, r).catch(() => undefined);
							reportedMoments.add(moment.id);
							setMode("closed");
						}}
					>
						{r}
					</button>
				))}
				<button type="button" onClick={() => setMode("menu")}>
					やめる
				</button>
			</span>
		);
	}

	if (mode === "delete") {
		return (
			<span className="menu-pop">
				<span className="small sub">この切り抜きを削除する？元に戻せません。</span>
				<button
					type="button"
					disabled={busy}
					style={{ background: "#B3261E", color: "#FFFFFF" }}
					onClick={async () => {
						setBusy(true);
						await onDelete?.().catch(() => undefined);
						setBusy(false);
						setMode("closed");
					}}
				>
					削除する
				</button>
				<button type="button" onClick={() => setMode("menu")}>
					やめる
				</button>
			</span>
		);
	}

	if (mode === "block") {
		return (
			<span className="menu-pop">
				<span className="small sub">この人の切り抜きを全部見えなくする？</span>
				<button
					type="button"
					onClick={() => {
						if (moment.authorKey) blockedAuthors.add(moment.authorKey);
						setMode("closed");
					}}
				>
					見えなくする
				</button>
				<button type="button" onClick={() => setMode("menu")}>
					やめる
				</button>
			</span>
		);
	}

	return (
		<span className="menu-pop">
			<a
				href={`https://x.com/intent/post?text=${encodeURIComponent(tagged)}&url=${encodeURIComponent(url)}`}
				target="_blank"
				rel="noopener noreferrer"
				onClick={() => track("share", { momentId: moment.id, detail: "x" })}
			>
				X
			</a>
			<a
				href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`}
				target="_blank"
				rel="noopener noreferrer"
				onClick={() => track("share", { momentId: moment.id, detail: "line" })}
			>
				LINE
			</a>
			<button
				type="button"
				onClick={async () => {
					track("share", { momentId: moment.id, detail: "copy" });
					await navigator.clipboard.writeText(`${text}\n${url}`);
					setCopied(true);
				}}
			>
				{copied ? "コピーした" : "リンクをコピー"}
			</button>
			{typeof navigator.share === "function" && (
				<button
					type="button"
					onClick={() => {
						track("share", { momentId: moment.id, detail: "native" });
						navigator.share({ title: "cool", text: tagged, url }).catch(() => undefined);
					}}
				>
					その他
				</button>
			)}
			{mine && onDelete && (
				<button type="button" onClick={() => setMode("delete")}>
					削除
				</button>
			)}
			{!mine && !reported && (
				<button type="button" onClick={() => setMode("report")}>
					通報
				</button>
			)}
			{!mine && moment.authorKey && (
				<button type="button" onClick={() => setMode("block")}>
					見えなくする
				</button>
			)}
			<button type="button" onClick={() => setMode("closed")}>
				閉じる
			</button>
		</span>
	);
};

export default MomentMenu;
