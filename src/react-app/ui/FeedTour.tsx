import { ArrowUp, Pointer, Volume2 } from "lucide-react";
import type { ReactNode } from "react";

// 初めての人への案内。本物のフィードの中で、動画の下（リアクションと操作の場所）に1つずつ出す。
// 音を出す → 上になぞって次の曲 → 3曲目でリアクション。無視してなぞっても、ふつうに使える
export type TourStep = "sound" | "swipe" | "react";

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
			{wide ? "↓ キーで次の曲" : "上になぞって次の曲"}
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
