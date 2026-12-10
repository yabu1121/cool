import { useRef } from "react";
import { Speaker } from "./Icons";
import { canSetVolume, volume } from "./store";

const VolumeControl = () => {
	const level = volume.use();
	const last = useRef(level > 0 ? level : 100);
	if (!canSetVolume()) return null;

	return (
		<div className="volume" onClick={(e) => e.stopPropagation()}>
			<button
				type="button"
				className="icon-btn"
				aria-label={level === 0 ? "音を出す" : "消音"}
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
				step={5}
				value={level}
				aria-label="音量"
				onChange={(e) => {
					const v = Number(e.target.value);
					if (v > 0) last.current = v;
					volume.set(v);
				}}
			/>
		</div>
	);
};

export default VolumeControl;
