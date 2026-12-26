import { Play, Send } from "lucide-react";
import { Link } from "react-router";
import { siApplemusic, siSpotify, siYoutubemusic } from "simple-icons";
import { momentPath, musicApps, songLength, type Song } from "../api";
import Brand from "./Brand";

const LOGOS = { "Apple Music": siApplemusic, Spotify: siSpotify, "YouTube Music": siYoutubemusic };

// 届いた切り抜きを聴き終わったとき：お返しに1曲送る → この曲を最初から → いつものアプリで開く。
// cool の中で続けられるものを先に置き、ほかのアプリはいちばん下に小さく出す
const ReplyCard = ({ song, video, onReact }: { song: Song; video?: string | null; onReact: () => void }) => (
	<section className="reply" aria-label="聴き終わったら">
		<Link to="/post" className="btn yellow block reply-send">
			<Send size={20} aria-hidden="true" />
			お返しに1曲送る
		</Link>
		<Link to={momentPath(song.id, 0, songLength(song), video)} state={{ song }} className="btn white block">
			<Play size={16} aria-hidden="true" />
			この曲を最初から聴く
		</Link>
		<div className="reply-foot">
			<span className="sub small">いつものアプリで開く</span>
			<span className="reply-apps">
				{musicApps(song).map((a) => (
					<a key={a.label} href={a.url} target="_blank" rel="noopener noreferrer">
						<span className="reply-app" style={{ color: `#${LOGOS[a.label].hex}` }}>
							<Brand path={LOGOS[a.label].path} size={24} />
						</span>
						{a.label}
					</a>
				))}
			</span>
			<button type="button" className="text-btn" onClick={onReact}>
				この切り抜きに反応する
			</button>
		</div>
	</section>
);

export default ReplyCard;
