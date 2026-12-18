import type { CSSProperties } from "react";

type Props = {
	/** 一辺の長さ（px）。中は割合で描くので、飛ばすときに大きさを変えても崩れない */
	size: number;
	art: string | null | undefined;
	/** 黄色い弧（いちばん反応した区間）。秒と曲の長さ */
	arc?: { start: number; end: number; len: number } | null;
	className?: string;
	style?: CSSProperties;
};

const R = 44;
const C = 2 * Math.PI * R;
const GROOVES = [47, 44.7, 42.4, 40.1, 37.8, 35.5];

// レコード盤：黒い盤と溝、いちばん反応した区間の黄色い弧、真ん中に大きめのジャケット（盤の 0.56）
const Vinyl = ({ size, art, arc, className = "", style }: Props) => {
	const total = Math.max(1, arc?.len ?? 1);
	const from = arc ? Math.max(0, arc.start) / total : 0;
	const span = arc ? Math.max(0.03, Math.min(1, (arc.end - arc.start) / total)) : 0;
	return (
		<span className={`vinyl ${className}`} style={{ width: size, height: size, ...style }} aria-hidden="true">
			<svg viewBox="0 0 100 100" className="vinyl-disc">
				<circle cx="50" cy="50" r="50" fill="#15191F" />
				{GROOVES.map((r) => (
					<circle key={r} cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,.05)" strokeWidth=".6" />
				))}
				{arc && arc.start >= 0 && (
					<circle
						cx="50"
						cy="50"
						r={R}
						fill="none"
						stroke="#FFD84D"
						strokeWidth="3.5"
						strokeLinecap="round"
						strokeDasharray={`${(span * C).toFixed(2)} ${C.toFixed(2)}`}
						transform={`rotate(${(from * 360 - 90).toFixed(2)} 50 50)`}
					/>
				)}
			</svg>
			{art ? <img className="vinyl-label" src={art} alt="" draggable={false} /> : <span className="vinyl-label blank" />}
			<span className="vinyl-hole" />
			<span className="vinyl-sheen" />
		</span>
	);
};

export default Vinyl;
