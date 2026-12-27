import { ArrowUp, ChevronLeft, Droplet, Music, Pointer, Scissors, Sparkles, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { siLine } from "simple-icons";
import Brand from "./Brand";
import Dial from "./Dial";
import { markGuideSeen } from "./guideStore";

const Swipe = ({ wide }: { wide: boolean }) => (
	<div className="fg-art fg-swipe" aria-hidden="true">
		<div className="fg-cards">
			<span className="fg-card dim">
				<span className="fg-video" />
				<span className="fg-line" />
			</span>
			<span className="fg-card">
				<span className="fg-video dark" />
				<span className="fg-line" />
			</span>
		</div>
		<span className="fg-gesture">
			{wide ? (
				<span className="fg-key">↓</span>
			) : (
				<>
					<ArrowUp size={28} />
					<Pointer size={46} />
				</>
			)}
		</span>
	</div>
);

const Send = () => (
	<div className="fg-art fg-send" aria-hidden="true">
		<span className="fg-message">
			<span className="fg-jacket">
				<Music size={22} />
			</span>
			<span className="fg-words">
				<b>ここ聴いて！</b>
				<span>アーティスト名</span>
			</span>
		</span>
		<span className="fg-line-btn">
			<Brand path={siLine.path} size={24} />
			LINE で送る
		</span>
	</div>
);

const CARDS = [
	{ icon: Zap, label: "カッケー！", n: 13, on: true },
	{ icon: Droplet, label: "シミル〜", n: 5 },
	{ icon: ArrowUp, label: "アガる！", n: 8 },
	{ icon: Sparkles, label: "トリハダ", n: 3 },
];

const Reactions = () => (
	<div className="fg-art fg-rx" aria-hidden="true">
		{CARDS.map(({ icon: I, label, n, on }) => (
			<span key={label} className={`fg-rx-card ${on ? "on" : ""}`}>
				<I size={17} />
				<span className="fg-rx-name">{label}</span>
				<span className="num">{n}</span>
				{on && <span className="fg-plus num">+1</span>}
			</span>
		))}
	</div>
);

const Cut = () => (
	<div className="fg-art fg-cut" aria-hidden="true">
		<Dial size={132} len={240} start={30} end={62} art="#2A323D" playing={false} />
		<span className="fg-col">
			<span className="fg-pill dark">
				<Scissors size={14} />
				ここから
			</span>
			<span className="fg-pill">
				<Scissors size={14} />
				ここまで
			</span>
		</span>
	</div>
);

const COUNT = 4;

// 最初の使い方ガイド（4枚）。初めてフィードを開いたときに一度だけ出し、フィードの「？」と設定の「使い方」からもう一度開ける。
// 暗くした画面の上に、画面いっぱいに近い大きなカードで重ねる。
// フィードでは「初めて来たときの案内」の代わりに出し、閉じたら案内も見たことにする（2つを続けて出さない）
// （開いている間だけ置く）
const FeedGuide = ({ wide, onClose }: { wide: boolean; onClose: () => void }) => {
	const [at, setAt] = useState(0);
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const d = dialog.current;
		if (d && !d.open) d.showModal();
	}, []);

	const go = (by: number) => setAt((n) => Math.min(COUNT - 1, Math.max(0, n + by)));

	// 「戻る」は最初の1枚で消え、押したボタンから選択が外れるので、キーは画面全体で受ける
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "ArrowRight") go(1);
			if (e.key === "ArrowLeft") go(-1);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const close = () => {
		markGuideSeen();
		onClose();
	};

	const steps = [
		{
			art: <Swipe wide={wide} />,
			title: wide ? "↓ キーで、次の曲" : "上になぞって次の曲",
			lines: ["曲のいいところだけ、", "次々に聴ける", "音は音量ボタンで出す"],
		},
		{ art: <Send />, title: "友だちに送れる", lines: ["開くと、送ったところから", "すぐ流れる"] },
		{ art: <Reactions />, title: "いいと思ったら押す", lines: ["切り抜いた人に届く"] },
		{ art: <Cut />, title: "自分でも切り抜ける", lines: ["好きなところで", "2回押すだけ"] },
	];
	const last = at === COUNT - 1;
	const step = steps[at];

	return (
		<dialog ref={dialog} className="guide" aria-labelledby="guide-title" onClose={close} onCancel={close}>
			<div key={at} className="guide-step rise">
				{step.art}
				<div className="guide-words">
					<h2 id="guide-title" className="guide-title">
						{step.title}
					</h2>
					<p className="guide-text">
						{step.lines.map((l) => (
							<span key={l}>{l}</span>
						))}
					</p>
				</div>
			</div>
			<div className="guide-dots" role="img" aria-label={`${steps.length}枚のうち${at + 1}枚目`}>
				{steps.map((s, i) => (
					<span key={s.title} className={i === at ? "on" : ""} />
				))}
			</div>
			<div className="guide-nav">
				{at > 0 && (
					<button type="button" className="btn guide-back" onClick={() => go(-1)}>
						<ChevronLeft size={20} aria-hidden="true" />
						戻る
					</button>
				)}
				<button type="button" className={`btn guide-next ${last ? "dark" : "yellow"}`} onClick={() => (last ? close() : go(1))} autoFocus>
					{last ? "はじめる" : "次へ"}
				</button>
			</div>
			{/* 「次へ」に先に選択が来るよう、とばすは後ろに置いて右上へ出す */}
			{!last && (
				<button type="button" className="text-btn guide-skip" onClick={close}>
					とばす
				</button>
			)}
		</dialog>
	);
};

export default FeedGuide;
