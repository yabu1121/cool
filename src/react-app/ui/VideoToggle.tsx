import { Pause, Play } from "./Icons";

const VideoToggle = ({ playing, onToggle }: { playing: boolean; onToggle: () => void }) => (
	<button
		type="button"
		className={`video-toggle ${playing ? "" : "paused"}`}
		aria-label={playing ? "一時停止" : "再生"}
		onClick={(e) => {
			e.stopPropagation();
			onToggle();
		}}
	>
		{playing ? <Pause size={22} /> : <Play size={20} />}
	</button>
);

export default VideoToggle;
