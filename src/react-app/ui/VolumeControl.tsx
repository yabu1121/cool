import { Volume1, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { canSetVolume, volume } from "./store";

type Props = {
	videoMuted: boolean;
	onUnmuteVideo: () => void;
};

// フィードの音量。音が出ていないあいだはボタンを黒くして目立たせる。
// 押すと音を出し、上に横長の小窓（つまみで強弱）を出す。iPhone は音量を変えられないので、音を出すだけ
const VolumeControl = ({ videoMuted, onUnmuteVideo }: Props) => {
	const level = volume.use();
	const last = useRef(level > 0 ? level : 100);
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	const adjustable = canSetVolume();
	const silent = videoMuted || level === 0;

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

	return (
		<div className="volume" ref={box}>
			<button
				type="button"
				className={`fd-round volume-btn ${silent ? "silent" : ""}`}
				aria-label="フィードの音量"
				aria-expanded={adjustable ? open : undefined}
				data-muted={silent}
				onClick={() => {
					if (videoMuted) onUnmuteVideo();
					else if (level === 0) volume.set(last.current);
					if (adjustable) setOpen((o) => !o);
				}}
			>
				{silent ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
			</button>
			{open && (
				<div className="volume-panel">
					<button
						type="button"
						className="volume-mute"
						aria-label={level === 0 ? "フィードの消音を解除" : "フィードを消音"}
						onClick={() => {
							if (level === 0) volume.set(last.current);
							else {
								last.current = level;
								volume.set(0);
							}
						}}
					>
						{level === 0 ? <VolumeX size={16} aria-hidden="true" /> : <Volume1 size={16} aria-hidden="true" />}
					</button>
					<input
						type="range"
						min={0}
						max={100}
						step={1}
						value={level}
						aria-label="音量"
						style={{ "--v": `${level}%` } as React.CSSProperties}
						onChange={(e) => {
							const v = Number(e.target.value);
							if (videoMuted) onUnmuteVideo();
							if (v > 0) last.current = v;
							volume.set(v);
						}}
					/>
					<Volume2 size={16} aria-hidden="true" />
				</div>
			)}
		</div>
	);
};

export default VolumeControl;
