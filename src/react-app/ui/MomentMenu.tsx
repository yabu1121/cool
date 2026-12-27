import { useState } from "react";
import { api, REPORT_REASONS, type Moment, type Song } from "../api";
import { More } from "./Icons";
import SendSheet from "./SendSheet";
import { blockedAuthors, reportedMoments } from "./store";

type Props = { moment: Moment; song: Song; mine?: boolean; onDelete?: () => Promise<void> };

const MomentMenu = ({ moment, song, mine = false, onDelete }: Props) => {
	const [mode, setMode] = useState<"closed" | "menu" | "report" | "block" | "delete">("closed");
	const [busy, setBusy] = useState(false);
	const [sending, setSending] = useState(false);
	const reported = reportedMoments.use().includes(moment.id);

	if (mode === "closed") {
		return (
			<>
				<button type="button" className="icon-btn" style={{ background: "none" }} aria-label="その他" onClick={() => setMode("menu")}>
					<More />
				</button>
				{sending && <SendSheet moment={moment} song={song} onClose={() => setSending(false)} />}
			</>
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
			<button
				type="button"
				onClick={() => {
					setMode("closed");
					setSending(true);
				}}
			>
				友だちに送る
			</button>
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
