import { useRef, type PointerEvent as RPE } from "react";
import { clock } from "../api";

type Range = { start: number; end: number };

type Props = {
	duration: number;
	now: number;
	marks: [number, number][];
	range: Range | null;
	editable: boolean;
	onSeek: (seconds: number) => void;
	onRange: (range: Range) => void;
};

const MAX = 60;

const Scrubber = ({ duration, now, marks, range, editable, onSeek, onRange }: Props) => {
	const bar = useRef<HTMLDivElement>(null);
	const drag = useRef<{ part: "start" | "end" | "move"; from: number; origin: Range } | null>(null);
	const pct = (s: number) => `${Math.min(100, Math.max(0, (s / duration) * 100))}%`;

	const secAt = (clientX: number) => {
		const r = bar.current?.getBoundingClientRect();
		if (!r) return 0;
		return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * duration);
	};

	const begin = (part: "start" | "end" | "move") => (e: RPE<HTMLElement>) => {
		if (!range) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		drag.current = { part, from: secAt(e.clientX), origin: range };
	};

	const move = (e: RPE<HTMLElement>) => {
		const d = drag.current;
		if (!d) return;
		const t = secAt(e.clientX);
		const { start, end } = d.origin;
		if (d.part === "start") {
			const s = Math.min(Math.max(0, t), end - 1);
			onRange({ start: Math.max(s, end - MAX), end });
		} else if (d.part === "end") {
			const en = Math.max(Math.min(duration, t), start + 1);
			onRange({ start, end: Math.min(en, start + MAX) });
		} else {
			const shift = Math.max(-start, Math.min(duration - end, t - d.from));
			onRange({ start: start + shift, end: end + shift });
		}
	};

	const end = () => {
		const d = drag.current;
		drag.current = null;
		if (d && range && d.part !== "end") onSeek(range.start);
	};

	return (
		<div className="scrub">
			<div
				className="scrub-bar"
				ref={bar}
				onPointerDown={(e) => onSeek(secAt(e.clientX))}
				role="slider"
				aria-label="再生位置"
				aria-valuemin={0}
				aria-valuemax={duration}
				aria-valuenow={Math.floor(now)}
				aria-valuetext={clock(now)}
				tabIndex={0}
				onKeyDown={(e) => {
					if (e.key === "ArrowRight") onSeek(Math.min(duration, Math.floor(now) + 5));
					if (e.key === "ArrowLeft") onSeek(Math.max(0, Math.floor(now) - 5));
				}}
			>
				<div className="scrub-track" />
				{marks.map(([s, e], i) => (
					<span key={i} className="scrub-mark" style={{ left: pct(s), width: pct(e - s) }} />
				))}
				{range && (
					<div className={`scrub-range ${editable ? "edit" : ""}`} style={{ left: pct(range.start), width: pct(range.end - range.start) }}>
						{editable && (
							<>
								<span className="scrub-mid" onPointerDown={begin("move")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
								<span
									className="scrub-handle l"
									aria-label="始まりをずらす"
									onPointerDown={begin("start")}
									onPointerMove={move}
									onPointerUp={end}
									onPointerCancel={end}
								/>
								<span
									className="scrub-handle r"
									aria-label="終わりをずらす"
									onPointerDown={begin("end")}
									onPointerMove={move}
									onPointerUp={end}
									onPointerCancel={end}
								/>
							</>
						)}
					</div>
				)}
				<span className="scrub-now" style={{ left: pct(now) }} />
			</div>
			<div className="scrub-labels num small sub">
				<span>0:00</span>
				<span>{clock(duration)}</span>
			</div>
		</div>
	);
};

export default Scrubber;
