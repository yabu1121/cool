import { VolumeX } from "lucide-react";

// 動画の音が消えているときだけ出す。埋め込みの上には何も重ねられない（YouTube の決まり）ので、見出しの行に置く
export const UnmuteButton = ({ onUnmute }: { onUnmute: () => void }) => (
	<button type="button" className="icon-btn sg-round unmute" aria-label="音を出す" title="音を出す" onClick={onUnmute}>
		<VolumeX size={18} aria-hidden="true" />
	</button>
);
