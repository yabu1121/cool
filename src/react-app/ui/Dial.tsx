import { useId, useRef, useState, type CSSProperties, type PointerEvent as RPE } from "react";

type Props = {
	size: number;
	len: number;
	start?: number;
	end?: number;
	others?: [number, number][];
	art?: string | null;
	center?: string;
	now?: number;
	playing?: boolean;
	label?: string;
	onSeek?: (seconds: number) => void;
	onRange?: (range: { start: number; end: number }) => void;
	editable?: boolean;
	/** なぞって選べる範囲。外は濃いグレーで塞ぎ、なぞっても境目で止める（反対側へ抜けない） */
	seekable?: { min: number; max: number } | null;
};

const R = 44;

const MAX = 60;
// これより大きく位置が変わったら（シーク・くり返しの頭に戻る）、なめらかにせずその場へ移す
const JUMP = 1.5;

const Dial = ({
	size,
	len,
	start = -1,
	end = -1,
	others = [],
	art,
	center = "",
	now = -1,
	playing = true,
	label,
	onSeek,
	onRange,
	editable = false,
	seekable = null,
}: Props) => {
	const id = useId().replace(/:/g, "");
	const svg = useRef<SVGSVGElement>(null);
	const drag = useRef<"start" | "end" | "seek" | null>(null);
	const total = Math.max(1, len);
	const pt = (t: number) => {
		const a = (t / total) * Math.PI * 2 - Math.PI / 2;
		return [50 + R * Math.cos(a), 50 + R * Math.sin(a)];
	};
	const arc = (s: number, e: number) => {
		if (!(e > s) || s < 0) return "";
		const [x1, y1] = pt(s);
		const [x2, y2] = pt(Math.min(e, s + total * 0.999));
		const large = (e - s) / total > 0.5 ? 1 : 0;
		return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
	};
	const locate = (e: RPE<SVGSVGElement>) => {
		const r = svg.current?.getBoundingClientRect();
		if (!r) return { t: 0, dist: 0 };
		const scale = r.width / 100;
		const dx = (e.clientX - (r.left + r.width / 2)) / scale;
		const dy = (e.clientY - (r.top + r.height / 2)) / scale;
		let a = Math.atan2(dx, -dy);
		if (a < 0) a += Math.PI * 2;
		return { t: Math.round((a / (Math.PI * 2)) * total), dist: Math.hypot(dx, dy) };
	};
	const near = (t: number, target: number) => {
		const d = Math.abs(t - target) / total;
		return Math.min(d, 1 - d) < 0.035;
	};
	// 選べる範囲の外に出たら、直前の位置に近い方の境目で止める（ぐるっと回して反対側へ抜けないように）
	const lastSeek = useRef<number | null>(null);
	const keepIn = (t: number) => {
		if (!seekable || (t >= seekable.min && t <= seekable.max)) return t;
		const prev = lastSeek.current ?? t;
		const around = (a: number, b: number) => {
			const d = Math.abs(a - b) % total;
			return Math.min(d, total - d);
		};
		return around(prev, seekable.min) <= around(prev, seekable.max) ? seekable.min : seekable.max;
	};
	const apply = (part: "start" | "end" | "seek", t: number) => {
		if (part === "seek") {
			const to = keepIn(Math.min(total, Math.max(0, t)));
			lastSeek.current = to;
			onSeek?.(to);
		} else if (part === "start") {
			const s = Math.min(Math.max(0, t), end - 1);
			onRange?.({ start: Math.max(s, end - MAX), end });
		} else {
			const en = Math.max(Math.min(total, t), start + 1);
			onRange?.({ start, end: Math.min(en, start + MAX) });
		}
	};
	const interactive = !!onSeek || !!onRange;
	const down = (e: RPE<SVGSVGElement>) => {
		const { t, dist } = locate(e);
		let part: "start" | "end" | "seek" | null = null;
		if (editable && start >= 0 && end > start && dist > 30) {
			if (near(t, end)) part = "end";
			else if (near(t, start)) part = "start";
		}
		if (!part && dist > 28 && dist < 52) part = "seek";
		if (part === "seek") lastSeek.current = seekable ? Math.min(seekable.max, Math.max(seekable.min, now)) : null;
		if (!part) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		drag.current = part;
		apply(part, t);
	};
	const move = (e: RPE<SVGSVGElement>) => {
		if (!drag.current) return;
		apply(drag.current, locate(e).t);
	};
	const up = () => {
		lastSeek.current = null;
		if (drag.current === "start") onSeek?.(start);
		drag.current = null;
	};

	// 再生位置（now）が来るたびに、前の位置からなめらかに動かす。大きく変わったときだけ飛ばす
	const [prevNow, setPrevNow] = useState(now);
	const [jumped, setJumped] = useState(false);
	if (now !== prevNow) {
		setPrevNow(now);
		setJumped(prevNow < 0 || now < prevNow || now - prevNow > JUMP);
	}

	const deg = (t: number) => `${((t / total) * 360).toFixed(2)}deg`;
	const othersD = others
		.map(([s, e]) => arc(s, e))
		.filter(Boolean)
		.join(" ");
	const clipD = arc(start, end);
	const live = now >= 0;
	const hasHead = (clipD && playing) || live;
	const headStyle = live
		? ({ transform: `rotate(${deg(now)})`, transition: jumped || !playing ? "none" : "transform 0.25s linear" } as CSSProperties)
		: ({
				"--a": clipD && playing ? deg(start) : deg(Math.max(0, now)),
				"--b": clipD && playing ? deg(end) : `calc(${deg(Math.max(0, now))} + ${playing ? 360 : 0}deg)`,
				"--dur": clipD && playing ? `${Math.min(30, Math.max(3, end - start))}s` : `${total}s`,
			} as CSSProperties);
	const isImage = !!art && /^(https?:)?\/\//.test(art);
	const hasCenter = center !== "";

	return (
		<svg
			ref={svg}
			className={`dial ${playing ? "" : "paused"} ${interactive ? "interactive" : ""}`}
			width={size}
			height={size}
			viewBox="0 0 100 100"
			role="img"
			aria-label={label ?? (clipD ? "曲の中の切り抜きの位置" : "曲")}
			onPointerDown={interactive ? down : undefined}
			onPointerMove={interactive ? move : undefined}
			onPointerUp={interactive ? up : undefined}
			onPointerCancel={interactive ? up : undefined}
		>
			<defs>
				<clipPath id={`rec-${id}`}>
					<circle cx="50" cy="50" r="35" />
				</clipPath>
			</defs>
			<circle cx="50" cy="50" r={R} fill="none" stroke="#E0EFF8" strokeWidth="7" />
			{seekable &&
				[arc(0, seekable.min), arc(seekable.max, total)]
					.filter(Boolean)
					.map((d) => <path key={d} className="dial-block" d={d} fill="none" strokeWidth="7" strokeLinecap="butt" />)}
			{othersD && <path className="arc" d={othersD} pathLength={100} fill="none" stroke="#8CC4E6" strokeWidth="7" strokeLinecap="round" />}
			{clipD && (
				<>
					<path d={clipD} fill="none" stroke="#2A323D" strokeWidth="11" strokeLinecap="round" />
					<path className="arc clip" d={clipD} pathLength={100} fill="none" stroke="#FFD84D" strokeWidth="7" strokeLinecap="round" />
				</>
			)}
			<g className="spin-in">
				<g className="spin">
					<circle cx="50" cy="50" r="35" fill={isImage ? "#2A323D" : (art ?? "#1F6F78")} />
					{isImage && <image href={art ?? undefined} x="15" y="15" width="70" height="70" preserveAspectRatio="xMidYMid slice" clipPath={`url(#rec-${id})`} />}
					<circle cx="50" cy="50" r="29" fill="none" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="0.6" />
					<circle cx="50" cy="50" r="23" fill="none" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="0.6" />
					<path d="M50 17a33 33 0 0 1 28 15.5" fill="none" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" />
					<circle cx="50" cy="22" r="1.6" fill="#FFFFFF" fillOpacity="0.75" />
				</g>
			</g>
			<circle cx="50" cy="50" r={hasCenter ? 24 : 4.5} fill={hasCenter ? "#FFFFFF" : "#F7F8F9"} />
			{hasCenter && (
				<text
					x="50"
					y={center.length > 7 ? 52.8 : 53.5}
					textAnchor="middle"
					fontFamily="Quicksand, sans-serif"
					fontWeight="700"
					fontSize={center.length > 7 ? 8 : 10}
					fill="#2A323D"
				>
					{center}
				</text>
			)}
			{editable && clipD && (
				<>
					{[start, end].map((t, i) => {
						const [x, y] = pt(t);
						return <circle key={i} className="knob" cx={x} cy={y} r="5.2" fill="#2A323D" stroke="#FFFFFF" strokeWidth="2" />;
					})}
				</>
			)}
			{hasHead && (
				<g className={`head ${live ? "live" : ""}`} style={headStyle}>
					<circle cx="50" cy="6" r="3.6" fill="#FFFFFF" stroke="#2A323D" strokeWidth="2" />
				</g>
			)}
		</svg>
	);
};

export default Dial;
