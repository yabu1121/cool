import { Ellipsis, Music, Share as ShareIcon, SquarePlay } from "lucide-react";
import { useState, type MouseEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import type { Song } from "../api";
import { Back } from "./Icons";

// 上の段：戻る・曲名。右側に置くもの（PC はボタン、スマホは切り抜きと「…」）は呼ぶ側から渡す
// 戻るは、アプリの中から来たなら1つ前へ。リンクから直接開いたなら back へ
export const SongHead = ({ song, back, children }: { song: Song; back: string; children?: ReactNode }) => {
	const navigate = useNavigate();
	const goBack = (e: MouseEvent) => {
		const inside = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
		if (!inside || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		navigate(-1);
	};
	return (
		<header className="sg-head">
			<Link to={back} className="icon-btn sg-round" aria-label="戻る" onClick={goBack}>
				<Back />
			</Link>
			<div className="sg-title">
				<h1 className="ellipsis">{song.title}</h1>
				<div className="sub ellipsis">{song.artistName}</div>
			</div>
			{children}
		</header>
	);
};

// 曲の「…」：動画を変える・Apple Music・曲を送る。音楽アプリを画面に出しているページでは、Apple Music を省く
export const SongMore = ({ song, onChangeVideo, music = true }: { song: Song; onChangeVideo?: () => void; music?: boolean }) => {
	const [open, setOpen] = useState(false);
	const [copied, setCopied] = useState(false);
	const send = async () => {
		const url = `${location.origin}/songs/${song.id}`;
		if (navigator.share) await navigator.share({ title: song.title, text: `${song.title} / ${song.artistName}`, url }).catch(() => undefined);
		else {
			await navigator.clipboard.writeText(url).catch(() => undefined);
			setCopied(true);
		}
	};
	return (
		<div className="sg-more">
			<button type="button" className="icon-btn sg-round" aria-label="曲のメニュー" aria-expanded={open} onClick={() => setOpen(!open)}>
				<Ellipsis size={18} aria-hidden="true" />
			</button>
			{open && (
				<>
					<button type="button" className="sg-more-shade" aria-label="閉じる" onClick={() => setOpen(false)} />
					<div className="sg-more-pop" role="menu">
						{onChangeVideo && (
							<button
								type="button"
								role="menuitem"
								onClick={() => {
									setOpen(false);
									onChangeVideo();
								}}
							>
								<SquarePlay size={16} aria-hidden="true" />
								動画を変える
							</button>
						)}
						{music && song.storeUrl && (
							<a role="menuitem" href={song.storeUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
								<Music size={16} aria-hidden="true" />
								Apple Music で聴く
							</a>
						)}
						<button type="button" role="menuitem" onClick={send}>
							<ShareIcon size={16} aria-hidden="true" />
							{copied ? "リンクをコピーしました" : "曲を送る"}
						</button>
					</div>
				</>
			)}
		</div>
	);
};
