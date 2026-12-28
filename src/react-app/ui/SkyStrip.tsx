import { useRef, useState, type KeyboardEvent, type PointerEvent as RPE } from "react";
import { clock, type Moment } from "../api";
import type { Range } from "../YouTubePlayer";
import { LEN_MAX, placeRange } from "./clipRange";
import { CLOUD } from "./Sky";
import { useSmoothTime } from "./useSmoothTime";

type Props = {
	duration: number;
	now: number;
	/** 流れているか。流れている間は毎フレームなめらかに動かす */
	playing: boolean;
	/** みんなの切り抜き。近いものをまとめて1つの雲にする */
	clips: Moment[];
	/** 選んだ区間。まだ選んでいない（聴いている）ときは null */
	range: Range | null;
	/** 聴いているときに黄色く見せる長さ（「今のとこ！」で選ばれる秒数） */
	len: number;
	/** 聴いているとき：この位置から流す */
	onSeek: (seconds: number) => void;
	/** 選んだあと：動かしている間、呼び続ける */
	onRange: (range: Range) => void;
	/** 選んだあと：指を離して区間が決まったとき */
	onCommit: (range: Range) => void;
};

type Drag = { part: "seek" | "move" | "end"; x: number; moved: boolean; start: number; len: number };
type Cloud = { start: number; people: number };

// 選んだ区間は、長さが何秒でもいつもこの幅で見せる（短い区間ほど細かく合わせられる）
const WIN = 156;
const HEIGHT = 94;
const LINE_Y = 59;
const CLOUD_GAP = 5;
const CLOUD_CENTER = 7.5;
const CLOUD_MAX = 52;
const SNAP = 1.2;
// これより動かなければ、なぞったのではなく押したと見る
const TAP_SLOP = 4;
// 画面の外まで描いておく幅（帯はいちばん広くて 440px）
const REACH = 260;

// 始まりが近い切り抜きを1つの雲にまとめ、人数を数える（同じ人が何本切り抜いても1人）
const cloudsOf = (clips: Moment[]): Cloud[] => {
	const groups: { start: number; people: Set<string> }[] = [];
	for (const m of [...clips].sort((a, b) => a.seconds - b.seconds)) {
		const who = m.authorKey ?? `clip:${m.id}`;
		const last = groups[groups.length - 1];
		if (groups.length > 0 && m.seconds - last.start <= CLOUD_GAP) last.people.add(who);
		else groups.push({ start: m.seconds, people: new Set([who]) });
	}
	return groups.map((g) => ({ start: g.start, people: g.people.size }));
};

const cloudHeight = (c: Cloud) => Math.min(CLOUD_MAX, 26 + c.people * 5);
const tickStep = (len: number) => (len <= 20 ? 5 : len <= 40 ? 10 : 20);

// 空の帯。円盤の外の輪をまっすぐ伸ばした線の上に、みんなが切り抜いたところを雲で浮かべる。
// 真ん中の枠は動かさず、空のほうを横に動かして場所を合わせる
const SkyStrip = ({ duration, now, playing, clips, range, len, onSeek, onRange, onCommit }: Props) => {
	const strip = useRef<HTMLDivElement>(null);
	const [drag, setDrag] = useState<Drag | null>(null);
	const smooth = useSmoothTime(now, playing && drag?.part !== "seek");

	const at = drag?.part === "seek" ? drag.start : Math.min(duration, smooth);
	// 右はしを引いている間は、目盛りの細かさを変えない（つまみが指から離れないように）
	const scale = WIN / (drag ? drag.len : range ? range.end - range.start : len);
	const from = range ? (drag?.part === "move" ? drag.start : range.start) : at - len;
	const to = range ? from + (range.end - range.start) : at;
	const x = (t: number) => (t - from) * scale - WIN / 2;
	const right = x(to);
	const clouds = cloudsOf(clips);

	const begin = (part: Drag["part"]) => (e: RPE<HTMLElement>) => {
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		setDrag({ part, x: e.clientX, moved: false, start: range ? range.start : at, len: range ? range.end - range.start : len });
	};

	const move = (e: RPE<HTMLElement>) => {
		if (!drag) return;
		const dx = e.clientX - drag.x;
		if (!drag.moved && Math.abs(dx) <= TAP_SLOP) return;
		if (drag.part === "end") {
			setDrag({ ...drag, moved: true });
			if (range) onRange(endAt(range, drag.len + dx / scale));
			return;
		}
		const max = range ? Math.floor(duration) - drag.len : duration;
		const start = Math.min(max, Math.max(0, drag.start - dx / scale));
		setDrag({ ...drag, x: e.clientX, moved: true, start });
		if (range) onRange(placeRange(start, drag.len, duration));
	};

	// 始まりは動かさず、長さだけを変える
	const endAt = (r: Range, size: number): Range => ({
		start: r.start,
		end: r.start + Math.max(1, Math.min(LEN_MAX, Math.floor(duration) - r.start, Math.round(size))),
	});

	const tapCloud = (clientX: number) => {
		const box = strip.current?.getBoundingClientRect();
		if (!box) return;
		const px = clientX - box.left - box.width / 2;
		const hit = clouds.find((c) => Math.abs(x(c.start + CLOUD_CENTER) - px) < cloudHeight(c));
		if (!hit) return;
		if (range) onCommit(placeRange(hit.start, range.end - range.start, duration));
		else onSeek(hit.start);
	};

	const end = (e: RPE<HTMLElement>) => {
		if (!drag) return;
		setDrag(null);
		if (!drag.moved) {
			if (drag.part !== "end") tapCloud(e.clientX);
			return;
		}
		if (!range) onSeek(Math.round(drag.start));
		else if (drag.part === "end") onCommit(range);
		else {
			// 雲の始まりの近くで離したら、そこにぴったり合わせる
			const near = clouds.find((c) => Math.abs(c.start - drag.start) < SNAP);
			onCommit(placeRange(near?.start ?? drag.start, drag.len, duration));
		}
	};

	const cancel = () => {
		if (drag?.moved && range) onCommit(range);
		setDrag(null);
	};

	const stepOf = (e: KeyboardEvent) => {
		const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (d !== 0) e.preventDefault();
		return d;
	};
	const slideKey = (e: KeyboardEvent) => {
		const d = stepOf(e);
		if (d === 0) return;
		if (range) onCommit(placeRange(range.start + d, range.end - range.start, duration));
		else onSeek(Math.min(duration, Math.max(0, Math.floor(now) + d)));
	};
	const endKey = (e: KeyboardEvent) => {
		e.stopPropagation();
		const d = stepOf(e);
		if (d !== 0 && range) onCommit(endAt(range, range.end - range.start + d));
	};

	const step = tickStep(WIN / scale);
	const firstTick = Math.max(0, Math.ceil((from - REACH / scale) / step) * step);
	const lastTick = Math.min(duration, from + (WIN + REACH) / scale);
	const ticks: number[] = [];
	for (let t = firstTick; t <= lastTick; t += step) ticks.push(t);

	const value = Math.floor(range ? range.start : now);
	const lineFrom = Math.max(-WIN / 2 - REACH, x(0));
	const lineTo = Math.min(WIN / 2 + REACH, x(duration));
	const pickedFrom = Math.max(x(0), -WIN / 2);
	const head = range ? Math.min(right, Math.max(-WIN / 2, x(at))) : right;

	return (
		<div
			ref={strip}
			className="sky-strip"
			role="slider"
			tabIndex={0}
			aria-label={range ? "切り抜く場所" : "再生位置"}
			aria-valuemin={0}
			aria-valuemax={Math.floor(duration)}
			aria-valuenow={value}
			aria-valuetext={range ? `${clock(range.start)}から${clock(range.end)}` : clock(value)}
			onKeyDown={slideKey}
			onPointerDown={begin(range ? "move" : "seek")}
			onPointerMove={move}
			onPointerUp={end}
			onPointerCancel={cancel}
		>
			<svg width="1" height={HEIGHT} aria-hidden="true">
				{clouds.map((c) => {
					const h = cloudHeight(c);
					const k = h / 50;
					const cx = x(c.start + CLOUD_CENTER);
					if (Math.abs(cx) > WIN / 2 + REACH) return null;
					const inside = c.start + CLOUD_CENTER * 2 > from && c.start < to;
					return (
						<g key={c.start} className="sky-cloud">
							<path d={CLOUD} fill="#fff" opacity={inside ? 1 : 0.7} transform={`translate(${cx - 68.5 * k} ${LINE_Y - 6 - 67 * k}) scale(${k})`} />
							<text x={cx} y={LINE_Y - 13}>
								{c.people}人
							</text>
						</g>
					);
				})}
				<path d={`M${lineFrom} ${LINE_Y}H${lineTo}`} className="sky-line" />
				<path d={`M${pickedFrom} ${LINE_Y}H${right}`} className="sky-picked edge" />
				<path d={`M${pickedFrom} ${LINE_Y}H${right}`} className="sky-picked" />
				{ticks.map((t) => (
					<text key={t} x={x(t)} y={HEIGHT - 9} className="num">
						{clock(t)}
					</text>
				))}
				{range && <circle cx={right} cy={LINE_Y} r="10" fill="#2a323d" stroke="#fff" strokeWidth="3" />}
				<circle className="sky-head" cx={head} cy={LINE_Y} r="7" fill="#fff" stroke="#2a323d" strokeWidth="3" />
			</svg>
			{range && (
				<div
					className="sky-end"
					style={{ transform: `translateX(${right}px)` }}
					role="slider"
					tabIndex={0}
					aria-label="長さ"
					aria-valuemin={1}
					aria-valuemax={LEN_MAX}
					aria-valuenow={range.end - range.start}
					aria-valuetext={`${range.end - range.start}秒`}
					onKeyDown={endKey}
					onPointerDown={begin("end")}
					onPointerMove={move}
					onPointerUp={end}
					onPointerCancel={cancel}
				/>
			)}
		</div>
	);
};

export default SkyStrip;
