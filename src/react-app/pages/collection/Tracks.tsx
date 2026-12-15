import { Zap } from "lucide-react";
import { clock, kindOf, REACTIONS } from "../../api";
import { REACTION_ICONS } from "../../ui/reactionIcons";
import { sideOf, type Rec } from "./records";

type Props = { rec: Rec; current: number; playing: boolean; onPick: (i: number) => void };

// 収録曲＝この曲で反応した（切り抜いた）切り抜き。流れている行は薄い黄色と動く波の印。押すとその区間へ
const Tracks = ({ rec, current, playing, onPick }: Props) => (
	<ol className="tracks" aria-label="収録曲">
		{rec.tracks.map((m, i) => {
			const on = i === current;
			const side = sideOf(i, rec.tracks.length);
			return (
				<li key={m.id}>
					<button
						type="button"
						className={`track ${on ? "on" : ""}`}
						aria-current={on ? "true" : undefined}
						aria-label={`${side} ${clock(m.seconds)} から ${clock(m.endSeconds)} ${kindOf(m.kind).label}`}
						onClick={() => onPick(i)}
					>
						<span className="num track-side">{side}</span>
						<span className="num track-range">
							{clock(m.seconds)} – {clock(m.endSeconds)}
						</span>
						<span className="track-kind">{kindOf(m.kind).label}</span>
						<span className="track-gap" />
						{on && (
							<span className={`eq ${playing ? "" : "still"}`} aria-hidden="true">
								<span />
								<span />
								<span />
								<span />
							</span>
						)}
						{rec.mine ? (
							<span className="num track-likes" aria-hidden="true">
								<Zap size={13} aria-hidden="true" />
								{m.likes}
							</span>
						) : (
							REACTIONS.filter((r) => m.kinds?.includes(r.id)).map((r) => {
								const I = REACTION_ICONS[r.id].icon;
								return (
									<span key={r.id} className="track-rx" style={{ background: r.bg, color: r.fg }} aria-hidden="true">
										<I size={14} strokeWidth={2.6} fill={REACTION_ICONS[r.id].fill ? "currentColor" : "none"} />
									</span>
								);
							})
						)}
					</button>
				</li>
			);
		})}
	</ol>
);

export default Tracks;
