import { useRef, type PointerEvent as RPE, type ReactNode } from "react";
import { clock } from "../api";

type Props = {
	start: number;
	end: number;
	now: number;
	live?: boolean;
	onSeek: (t: number) => void;
	label?: string;
	/** 左に置く札（フィードの「今週 N位」） */
	children?: ReactNode;
};

// 切り抜きの区間の中での進み。左に始まり、右に終わり。押す・なぞると区間の中の位置へ動かす
const RangeProgress = ({ start, end, now, live = true, onSeek, label = "区間の中の再生位置", children }: Props) => {
	const bar = useRef<HTMLDivElement>(null);
	const len = Math.max(1, end - start);
	const t = Math.min(end, Math.max(start, now));
	const pct = ((t - start) / len) * 100;
	const at = (e: RPE<HTMLDivElement>) => {
		const r = bar.current?.getBoundingClientRect();
		if (!r) return start;
		return Math.round(start + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * len);
	};
	return (
		<div className="fd-progress">
			{children}
			<span className="num fd-edge">{clock(start)}</span>
			<div
				ref={bar}
				className="fd-bar"
				role="slider"
				tabIndex={live ? 0 : -1}
				aria-label={label}
				aria-valuemin={start}
				aria-valuemax={end}
				aria-valuenow={Math.floor(t)}
				aria-valuetext={clock(t)}
				onPointerDown={(e) => {
					if (!live) return;
					e.currentTarget.setPointerCapture(e.pointerId);
					onSeek(at(e));
				}}
				onPointerMove={(e) => {
					if (live && e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(at(e));
				}}
				onKeyDown={(e) => {
					if (e.key === "ArrowRight") onSeek(Math.min(end, Math.floor(t) + 1));
					if (e.key === "ArrowLeft") onSeek(Math.max(start, Math.floor(t) - 1));
				}}
			>
				<span className="fd-bar-fill" style={{ width: `${pct}%` }} />
				<span className="fd-bar-knob" style={{ left: `${pct}%` }} />
			</div>
			<span className="num fd-edge">{clock(end)}</span>
		</div>
	);
};

export default RangeProgress;
