import { ArrowDown, ArrowUp, Play, Pointer, Scissors, Volume2 } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

// 初めての人への案内。本物のフィードの中で、動画の下（リアクションと操作の場所）に1つずつ出す。
// ここから聴く → 上になぞって次の曲 → 2曲目でリアクション → 下の✂で好きな曲を切り抜く。無視してなぞっても、ふつうに使える。
// 「音を出す」は、押しても音つきの再生をブラウザに止められたときだけ出る
export type TourStep = "listen" | "sound" | "swipe" | "react" | "cut";

// 動画を流さずに待っているときに出す。押すと、切り抜きの頭から音つきで流れる
export const ListenStep = ({ onListen }: { onListen: () => void }) => (
	<div className="tour-step">
		<button type="button" className="btn yellow block tour-sound" onClick={onListen}>
			<Play size={26} fill="currentColor" aria-hidden="true" />
			ここから聴く
		</button>
	</div>
);

export const SoundStep = ({ onSound }: { onSound: () => void }) => (
	<div className="tour-step">
		<button type="button" className="btn yellow block tour-sound" onClick={onSound}>
			<Volume2 size={26} aria-hidden="true" />
			音を出す
		</button>
	</div>
);

export const SwipeStep = ({ wide, onNext }: { wide: boolean; onNext: () => void }) => (
	<div className="tour-step">
		<button type="button" className="tour-swipe" onClick={onNext}>
			{wide ? (
				<span className="fg-key" aria-hidden="true">
					↓
				</span>
			) : (
				<span className="tour-hand" aria-hidden="true">
					<ArrowUp size={24} />
					<Pointer size={44} />
				</span>
			)}
			{wide ? "↓ キーかスクロールで次の曲" : "上になぞって次の曲"}
		</button>
	</div>
);

// 案内が終わっても包みは残す。外すとリアクションの部品が作り直され、押した数が消えるため
export const ReactStep = ({ on, onReact, children }: { on: boolean; onReact: () => void; children: ReactNode }) => (
	<div className={on ? "tour-react tour-ring" : undefined} onClickCapture={on ? onReact : undefined}>
		{on && (
			<span className="tour-label" role="status">
				いいと思ったら押す
			</span>
		)}
		{children}
	</div>
);

// メニューの✂へ誘う。PC は✂が動画のすぐ隣で指せないので、ここにもボタンを出す。
// リアクションと操作は、場所と押した数を残すために隠すだけにして、その上に出す
export const CutStep = ({ on, wide, children }: { on: boolean; wide: boolean; children: ReactNode }) => (
	<div className="tour-under">
		<div className={on ? "tour-hidden" : undefined}>{children}</div>
		{on &&
			(wide ? (
				<div className="tour-cut" role="status">
					好きな曲を切り抜いてみる
					<Link to="/post" className="btn yellow block">
						<Scissors size={20} aria-hidden="true" />
						曲を選ぶ
					</Link>
				</div>
			) : (
				<Link to="/post" className="tour-cut">
					好きな曲を切り抜いてみる
					<ArrowDown className="tour-hand" size={34} aria-hidden="true" />
				</Link>
			))}
	</div>
);
