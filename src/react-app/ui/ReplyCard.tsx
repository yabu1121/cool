import { Play, Send } from "lucide-react";
import { Link } from "react-router";
import { momentPath, songLength, type Song } from "../api";
import MusicApps from "./MusicApps";

// 届いた切り抜きを聴き終わったとき：お返しに1曲送る → この曲を最初から → いつものアプリで開く。
// cool の中で続けられるものを先に置き、ほかのアプリはいちばん下に小さく出す
const ReplyCard = ({ song, video, onReact }: { song: Song; video?: string | null; onReact: () => void }) => (
	<section className="reply" aria-label="聴き終わったら">
		<Link to="/post?reply=1" className="btn yellow block reply-send">
			<Send size={20} aria-hidden="true" />
			お返しに1曲送る
		</Link>
		<Link to={momentPath(song.id, 0, songLength(song), video)} state={{ song }} className="btn white block">
			<Play size={16} aria-hidden="true" />
			この曲を最初から聴く
		</Link>
		<div className="reply-foot">
			<MusicApps song={song} />
			<button type="button" className="text-btn" onClick={onReact}>
				この切り抜きに反応する
			</button>
		</div>
	</section>
);

export default ReplyCard;
