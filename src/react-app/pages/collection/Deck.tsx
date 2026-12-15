import { Pause, Play } from "lucide-react";
import { useEffect, useRef, type Ref } from "react";
import { REACTIONS, songLength, type Reaction } from "../../api";
import { REACTION_ICONS } from "../../ui/reactionIcons";
import { bigArt, type Rec } from "./records";
import Vinyl from "./Vinyl";

type Props = {
	rec: Rec | null;
	/** 盤のジャケット（飛んでくる先）。動きのために外から触る */
	discRef: Ref<HTMLSpanElement>;
	armDown: boolean;
	spinning: boolean;
	/** 盤が飛んでいるあいだは、乗せる先の盤を隠す */
	hideDisc: boolean;
	playing: boolean;
	onToggle: () => void;
	summary: { month: number; total: number; rx: Record<Reaction, number> };
	big: boolean;
};

// 何も乗っていないとき：cool のロゴの円盤がゆっくり回る
const LogoDisc = () => (
	<span className="deck-logo" aria-hidden="true">
		<svg viewBox="0 0 100 100">
			<circle cx="50" cy="50" r="41" fill="none" stroke="#E0EFF8" strokeWidth="12" />
			<circle
				cx="50"
				cy="50"
				r="41"
				fill="none"
				stroke="#FFD84D"
				strokeWidth="14"
				strokeLinecap="round"
				strokeDasharray="46.37 257.61"
				transform="rotate(-90 50 50)"
			/>
			<circle cx="50" cy="50" r="28" fill="#2A323D" />
			<circle
				cx="50"
				cy="50"
				r="21"
				fill="none"
				stroke="rgba(255,255,255,.45)"
				strokeWidth="5"
				strokeLinecap="round"
				strokeDasharray="22.43 131.95"
				transform="rotate(-90 50 50)"
			/>
			<circle cx="50" cy="50" r="6" fill="#F7F8F9" />
		</svg>
	</span>
);

// トーンアーム：台座・置き台・アーム（おもり・支点・パイプ・曲がったヘッドシェル・カートリッジと針）
const Tonearm = ({ down }: { down: boolean }) => (
	<span className="arm" aria-hidden="true">
		<span className="arm-base" />
		<span className="arm-rest" />
		<span className={`arm-swing ${down ? "down" : ""}`}>
			<span className="arm-weight" />
			<span className="arm-pipe" />
			<span className="arm-pivot" />
			<span className="arm-head">
				<span className="arm-neck" />
				<span className="arm-shell">
					<span className="arm-cart" />
					<span className="arm-needle" />
				</span>
			</span>
		</span>
	</span>
);

// 盤は 33 回転（1.8 秒で1周）。進みのバーと同じく requestAnimationFrame で毎フレーム回し、
// 止めたらその角度のまま止まり、また流れたらそこから回りだす（CSS の回転を外すと 0 度へ戻ってしまうため）
const TURN_MS = 1800;

const useTurn = (on: boolean) => {
	const el = useRef<HTMLSpanElement>(null);
	const angle = useRef(0);
	useEffect(() => {
		if (!on) return;
		let frame = 0;
		let last = performance.now();
		const step = (now: number) => {
			angle.current = (angle.current + ((now - last) / TURN_MS) * 360) % 360;
			last = now;
			if (el.current) el.current.style.transform = `rotate(${angle.current.toFixed(2)}deg)`;
			frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [on]);
	return el;
};

const Deck = ({ rec, discRef, armDown, spinning, hideDisc, playing, onToggle, summary, big }: Props) => {
	const size = big ? 279 : 192;
	const turn = useTurn(spinning);
	return (
		<section className={`deck ${rec ? "on" : ""}`} aria-label="プレーヤー">
			<div className="platter">
				{rec ? (
					<button type="button" className="platter-btn" onClick={onToggle} aria-label={playing ? "止める" : "流す"}>
						<span ref={turn} className={`deck-spin ${spinning ? "spinning" : ""}`}>
							<Vinyl
								size={size}
								art={bigArt(rec.song.artworkUrl)}
								arc={{ start: rec.top.seconds, end: rec.top.endSeconds, len: songLength(rec.song) }}
								style={{ visibility: hideDisc ? "hidden" : undefined }}
							/>
						</span>
						<span className="deck-disc-anchor" ref={discRef} style={{ width: size, height: size }} />
						<span className="platter-state">{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</span>
					</button>
				) : (
					<LogoDisc />
				)}
			</div>
			<Tonearm down={armDown} />
			<div className="deck-stats" aria-label={`${summary.month}月 反応した ${summary.total}`}>
				<span className="deck-total">
					<span className="deck-small">{summary.month}月</span>
					<span className="num deck-big">{summary.total}</span>
					<span className="deck-small">反応した</span>
				</span>
				{REACTIONS.map((r) => {
					const I = REACTION_ICONS[r.id].icon;
					return (
						<span key={r.id} className="num deck-rx" style={{ color: r.bg }} aria-label={`${r.label} ${summary.rx[r.id]}`}>
							<I size={big ? 13 : 11} strokeWidth={2.6} aria-hidden="true" />
							{summary.rx[r.id]}
						</span>
					);
				})}
			</div>
		</section>
	);
};

export default Deck;
