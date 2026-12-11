import { useEffect, useRef, useState } from "react";
import { Speaker } from "./Icons";
import { canSetVolume, volume } from "./store";

type Props = {
	videoMuted: boolean;
	onUnmuteVideo: () => void;
};

const VolumeControl = ({ videoMuted, onUnmuteVideo }: Props) => {
	const level = volume.use();
	const last = useRef(level > 0 ? level : 100);
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const close = (e: PointerEvent) => {
			if (!box.current?.contains(e.target as Node)) setOpen(false);
		};
		const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", esc);
		};
	}, [open]);

	if (!canSetVolume()) return null;

	return (
		<div className="volume" ref={box}>
			<button
				type="button"
				className="volume-btn"
				aria-label="フィードの音量"
				aria-expanded={open}
				aria-controls="feed-volume-panel"
				onClick={() => {
					if (videoMuted) onUnmuteVideo();
					setOpen((o) => !o);
				}}
			>
				<Speaker off={level === 0 || videoMuted} />
				<span className="num small">{level}</span>
			</button>
			{open && (
				<div className="volume-panel" id="feed-volume-panel">
					<p className="small sub">フィードのすべての切り抜きに効きます</p>
					<div className="row" style={{ gap: 6 }}>
						<button
							type="button"
							className="icon-btn"
							aria-label={level === 0 ? "フィードの消音を解除" : "フィードを消音"}
							onClick={() => {
								if (level === 0) volume.set(last.current);
								else {
									last.current = level;
									volume.set(0);
								}
							}}
						>
							<Speaker off={level === 0} />
						</button>
						<input
							type="range"
							min={0}
							max={100}
							step={1}
							value={level}
							aria-label="音量"
							onChange={(e) => {
								const v = Number(e.target.value);
								if (videoMuted) onUnmuteVideo();
								if (v > 0) last.current = v;
								volume.set(v);
							}}
						/>
					</div>
				</div>
			)}
		</div>
	);
};

export default VolumeControl;
