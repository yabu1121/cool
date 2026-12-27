import { Link2, Share } from "lucide-react";
import { useState } from "react";
import { siLine, siX } from "simple-icons";
import { clipUrl, friendText, lineShareUrl, shareText, type Moment, type Song } from "../api";
import { track } from "../track";
import Brand from "./Brand";
import { useWide } from "./useWide";

// 送る中身：届く文 → LINE → リンクをコピー・X・ほかのアプリ。
// 「友だちに送る」のシートと、切り抜いた直後の画面（その場に出す）で使う
const SendPanel = ({ moment, song }: { moment: Moment; song: Song }) => {
	const [copied, setCopied] = useState(false);
	const wide = useWide();
	const url = clipUrl(moment.id);
	const text = friendText(song, moment);
	const sent = (detail: string) => track("share", { momentId: moment.id, detail });

	const copy = async () => {
		sent("copy");
		try {
			await navigator.clipboard.writeText(`${text}\n${url}`);
			setCopied(true);
		} catch {
			// コピーできない画面では、押す前の表示のままにする
		}
	};
	const other = async () => {
		sent("native");
		await navigator.share({ title: "cool", text, url }).catch(() => undefined);
	};

	return (
		<>
			<div className="send-preview">
				{song.artworkUrl ? <img src={song.artworkUrl} alt="" width={60} height={60} /> : <span className="ma-art" />}
				<div>
					<p className="send-text">{text}</p>
					<p className="sub small ellipsis">{song.artistName}</p>
				</div>
			</div>
			<a className="btn send-line" href={lineShareUrl(moment.id, text, wide)} target="_blank" rel="noopener noreferrer" onClick={() => sent("line")}>
				<Brand path={siLine.path} size={24} />
				LINE で送る
			</a>
			<div className="send-others">
				<button type="button" className="ma-brand" onClick={copy}>
					<span className="ma-circle">
						<Link2 size={18} aria-hidden="true" />
					</span>
					{copied ? "コピーした" : "リンクをコピー"}
				</button>
				<a
					className="ma-brand x"
					href={`https://x.com/intent/post?text=${encodeURIComponent(shareText(song, moment))}&url=${encodeURIComponent(url)}`}
					target="_blank"
					rel="noopener noreferrer"
					onClick={() => sent("x")}
				>
					<span className="ma-circle">
						<Brand path={siX.path} size={20} />
					</span>
					X
				</a>
				{typeof navigator.share === "function" && (
					<button type="button" className="ma-brand" onClick={other}>
						<span className="ma-circle">
							<Share size={18} aria-hidden="true" />
						</span>
						ほかのアプリ
					</button>
				)}
			</div>
		</>
	);
};

export default SendPanel;
