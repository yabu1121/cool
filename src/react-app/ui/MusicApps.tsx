import { siApplemusic, siSpotify, siYoutubemusic } from "simple-icons";
import { musicApps, type Song } from "../api";
import Brand from "./Brand";

const LOGOS = { "Apple Music": siApplemusic, Spotify: siSpotify, "YouTube Music": siYoutubemusic };

// いつもの音楽アプリで開くアイコンの並び。cool から離れる操作なので、どの画面でも後ろのほうに置く
const MusicApps = ({ song }: { song: Pick<Song, "title" | "artistName" | "storeUrl"> }) => (
	<>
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
	</>
);

export default MusicApps;
