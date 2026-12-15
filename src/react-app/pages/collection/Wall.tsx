import type { CSSProperties } from "react";
import { songLength } from "../../api";
import { bigArt, type Rec } from "./records";
import Vinyl from "./Vinyl";

type Props = {
	recs: Rec[];
	wide: boolean;
	/** 押した盤と、その盤の要素（プレーヤーへ飛ばす元） */
	onPick: (rec: Rec, disc: HTMLElement) => void;
};

// 棚に並べる：月ごとに木の棚板。スマホは1段4枚、PC は1段8枚。
// ジャケットのうしろから黒い盤の頭がのぞき、少しずつ傾ける。出るときは下から順にばねで立つ
const Wall = ({ recs, wide, onPick }: Props) => {
	const per = wide ? 8 : 4;
	const months: { key: string; label: string; recs: Rec[] }[] = [];
	for (const r of recs) {
		const last = months[months.length - 1];
		if (last?.key === r.month) last.recs.push(r);
		else months.push({ key: r.month, label: r.monthLabel, recs: [r] });
	}
	let order = 0;
	return (
		<div className="wall">
			{months.map((m, mi) => {
				const rows: Rec[][] = [];
				for (let i = 0; i < m.recs.length; i += per) rows.push(m.recs.slice(i, i + per));
				return (
					<section key={m.key} className="wall-month" aria-label={`${m.label}月`}>
						<h2 className="wall-head">
							<span>{m.label}月</span>
							<span className="sub wall-count">{m.recs.length}枚</span>
						</h2>
						{rows.map((row, ri) => (
							<div key={ri} className="wall-row">
								<ul className="wall-items">
									{row.map((r, j) => {
										const i = ri * per + j;
										const n = r.tracks.length;
										const style = { "--tilt": `${((i * 7 + mi * 3) % 5) - 2}deg`, "--delay": `${Math.min(order++, 24) * 45}ms` } as CSSProperties;
										return (
											<li key={r.key} className="wall-item" style={style}>
												<button
													type="button"
													className="wall-rec"
													aria-label={`${r.song.title} ${r.song.artistName} をプレーヤーに乗せる`}
													onClick={(e) => {
														const disc = e.currentTarget.querySelector<HTMLElement>(".wall-disc");
														if (disc) onPick(r, disc);
													}}
												>
													<Vinyl
														className="wall-disc"
														size={wide ? 112 : 72}
														art={bigArt(r.song.artworkUrl)}
														arc={{ start: r.top.seconds, end: r.top.endSeconds, len: songLength(r.song) }}
													/>
													<span className="wall-jacket">
														{r.song.artworkUrl ? <img src={r.song.artworkUrl} alt="" draggable={false} /> : <span className="wall-blank">{r.song.title}</span>}
													</span>
													{r.mine && <span className="num my-cut small">MY CUT</span>}
												</button>
												{/* 数はジャケットの外（下）に。ジャケットの絵には何も重ねない */}
												{n > 1 && <span className={`num wall-n ${n >= 3 ? "hot" : ""}`}>×{n}</span>}
											</li>
										);
									})}
								</ul>
								<span className="wall-board" aria-hidden="true" />
							</div>
						))}
					</section>
				);
			})}
		</div>
	);
};

export default Wall;
