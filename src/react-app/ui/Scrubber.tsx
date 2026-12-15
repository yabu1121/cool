import { useRef, useState, type PointerEvent as RPE } from "react";
import { clock } from "../api";
import { useSmoothTime } from "./useSmoothTime";

type Range = { start: number; end: number };
type Part = "start" | "end" | "move";
type View = { from: number; to: number };

type Props = {
	duration: number;
	now: number;
	/** 流れているか。流れている間は、つまみを毎フレームなめらかに動かす */
	playing?: boolean;
	marks: [number, number][];
	range: Range | null;
	editable: boolean;
	onSeek: (seconds: number) => void;
	onRange: (range: Range) => void;
	/** ここより前は選べない（「ここから」を押したあとの始まり）。塞いだ見た目にする */
	floor?: number | null;
	/** ここより後は選べない（「ここから」から最長60秒の先）。floor と同じく塞いだ見た目にする */
	ceil?: number | null;
	/** つまみを離したとき。終わりを動かしたら終わりの手前から、それ以外は始まりから流す */
	onCommit?: (part: Part, range: Range) => void;
};

const MAX = 60;
const ZOOM_PAD_MIN = 8;
// 区間の端が拡大の範囲の端にこれより近づいたら、範囲を作り直す
const ZOOM_EDGE = 2;

// 区間を直すときは、区間のまわりだけを拡大して出す（1秒ずつ合わせやすいように）
const zoomAround = (range: Range, duration: number): View => {
	const pad = Math.max(ZOOM_PAD_MIN, (range.end - range.start) * 0.6);
	return { from: Math.max(0, range.start - pad), to: Math.min(duration, range.end + pad) };
};

const Scrubber = ({ duration, now, playing = false, marks, range, editable, floor = null, ceil = null, onSeek, onRange, onCommit }: Props) => {
	const bar = useRef<HTMLDivElement>(null);
	const drag = useRef<{ part: Part; from: number; origin: Range } | null>(null);
	// 拡大の範囲は区間を決めたときに決めて、そのまま保つ（つまみや ± で目盛りが変わり、つまみが指から離れないように）。
	// 区間が範囲の端に近づいたときだけ作り直す。つまみを動かしている間は作り直さない
	const [zoomView, setZoomView] = useState<View | null>(null);
	const [dragging, setDragging] = useState(false);
	const [scrubbing, setScrubbing] = useState<number | null>(null);
	// なぞっている指が塞いだところに入っているか（入っていたら、そこから先へは行けないことを見せる）
	const [pushing, setPushing] = useState<"before" | "after" | null>(null);

	const zoomed = editable && range !== null;
	if (zoomed && !dragging) {
		const v = zoomView;
		const nearEdge =
			!v || range.start < v.from || range.end > v.to || (v.from > 0 && range.start < v.from + ZOOM_EDGE) || (v.to < duration && range.end > v.to - ZOOM_EDGE);
		if (nearEdge) setZoomView(zoomAround(range, duration));
	} else if (!zoomed && zoomView) setZoomView(null);
	const view: View = zoomed ? (zoomView ?? zoomAround(range, duration)) : { from: 0, to: duration };
	const span = Math.max(1, view.to - view.from);
	const pos = (s: number) => Math.min(100, Math.max(0, ((s - view.from) / span) * 100));
	const pct = (s: number) => `${pos(s)}%`;
	const width = (s: number, e: number) => `${Math.max(0, pos(e) - pos(s))}%`;

	const secAt = (clientX: number) => {
		const r = bar.current?.getBoundingClientRect();
		if (!r) return 0;
		return Math.round(view.from + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span);
	};

	// なぞっている間も、塞いだところ（floor より前・ceil より後）には入らない
	const lo = floor !== null ? Math.floor(floor) + 1 : 0;
	const hi = ceil !== null ? Math.min(duration, Math.floor(ceil) - 1) : duration;
	const scrubSec = (clientX: number) => Math.min(hi, Math.max(lo, secAt(clientX)));

	const begin = (part: Part) => (e: RPE<HTMLElement>) => {
		if (!range) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		setDragging(true);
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
		setDragging(false);
		if (!d || !range) return;
		if (onCommit) onCommit(d.part, range);
		else if (d.part !== "end") onSeek(range.start);
	};

	// バーは押したまま左右になぞれる。動画を送るのは離したときだけ（なぞっている間に何度も飛ばさない）
	const scrubAt = (clientX: number) => {
		setScrubbing(scrubSec(clientX));
		const raw = secAt(clientX);
		setPushing(floor !== null && raw < lo ? "before" : ceil !== null && raw > hi ? "after" : null);
	};
	const scrubDown = (e: RPE<HTMLDivElement>) => {
		e.currentTarget.setPointerCapture(e.pointerId);
		scrubAt(e.clientX);
	};
	const scrubMove = (e: RPE<HTMLDivElement>) => {
		if (scrubbing !== null) scrubAt(e.clientX);
	};
	const scrubUp = () => {
		if (scrubbing === null) return;
		onSeek(scrubbing);
		setScrubbing(null);
		setPushing(null);
	};

	// なぞっている間は指の位置、それ以外は再生位置をなめらかにしたもの
	const smooth = useSmoothTime(now, playing && scrubbing === null);
	const shownNow = scrubbing ?? Math.min(duration, smooth);
	const nowVisible = shownNow >= view.from && shownNow <= view.to;

	return (
		<div className={`scrub ${zoomed ? "zoomed" : ""}`}>
			<div
				className="scrub-bar"
				ref={bar}
				onPointerDown={scrubDown}
				onPointerMove={scrubMove}
				onPointerUp={scrubUp}
				onPointerCancel={() => {
					setScrubbing(null);
					setPushing(null);
				}}
				role="slider"
				aria-label="再生位置"
				aria-valuemin={0}
				aria-valuemax={duration}
				aria-valuenow={Math.floor(now)}
				aria-valuetext={clock(now)}
				tabIndex={0}
				onKeyDown={(e) => {
					const step = zoomed ? 1 : 5;
					if (e.key === "ArrowRight") onSeek(Math.min(duration, Math.floor(now) + step));
					if (e.key === "ArrowLeft") onSeek(Math.max(0, Math.floor(now) - step));
				}}
			>
				<div className="scrub-track" />
				{zoomed &&
					Array.from({ length: Math.floor(view.to) - Math.ceil(view.from) + 1 }, (_, k) => Math.ceil(view.from) + k)
						.filter((s) => s % 5 === 0)
						.map((s) => <span key={s} className={`scrub-tick ${s % 10 === 0 ? "major" : ""}`} style={{ left: pct(s) }} />)}
				{marks.map(([s, e], i) => (e < view.from || s > view.to ? null : <span key={i} className="scrub-mark" style={{ left: pct(s), width: width(s, e) }} />))}
				{floor !== null && floor > view.from && (
					<span
						className={`scrub-block ${pushing === "before" ? "pushing" : ""}`}
						title="「ここから」より前は選べません"
						style={{ left: 0, width: width(view.from, floor) }}
						aria-hidden="true"
					/>
				)}
				{ceil !== null && ceil < view.to && (
					<span
						className={`scrub-block ${pushing === "after" ? "pushing" : ""}`}
						title="区間は最長60秒なので、ここより後は選べません"
						style={{ left: pct(ceil), width: width(ceil, view.to) }}
						aria-hidden="true"
					/>
				)}
				{range && (
					<div className={`scrub-range ${editable ? "edit" : ""}`} style={{ left: pct(range.start), width: width(range.start, range.end) }}>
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
				{nowVisible && <span className="scrub-now" style={{ left: pct(shownNow) }} />}
				{scrubbing !== null && (
					<span className={`scrub-bubble num ${pushing ? `pushing ${pushing}` : ""}`} style={{ left: pct(scrubbing) }} role={pushing ? "status" : undefined}>
						{pushing === "before"
							? `${clock(scrubbing - 1)} より前は選べません`
							: pushing === "after"
								? `${clock(hi + 1)} より後は選べません（最長60秒）`
								: clock(scrubbing)}
					</span>
				)}
			</div>
			<div className="scrub-labels num small sub">
				<span>{clock(view.from)}</span>
				{zoomed && <span>拡大中・なぞって合わせる</span>}
				<span>{clock(view.to)}</span>
			</div>
		</div>
	);
};

export default Scrubber;
