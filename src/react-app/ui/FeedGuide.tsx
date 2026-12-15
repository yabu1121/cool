import { ArrowRight, ArrowUp, Droplet, Pointer, Scissors, Sparkles, Volume1, Volume2, VolumeX, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Dial from "./Dial";
import { SEEN_KEY as WELCOME_KEY } from "./welcomeStore";

// フィードの見かた。初めてフィードを開いたときに一度だけ、4枚で出す（スマホは下からのシート、PC は真ん中の小窓）。
// フィードでは「初めて来たときの案内」の代わりに出し、閉じたら案内も見たことにする（2つを続けて出さない）
export const GUIDE_KEY = "cool:feed-guide-seen";

const seen = () => {
	try {
		return !!localStorage.getItem(GUIDE_KEY);
	} catch {
		return true;
	}
};

const markSeen = () => {
	try {
		localStorage.setItem(GUIDE_KEY, "1");
		localStorage.setItem(WELCOME_KEY, "1");
	} catch {
		// 保存できなくても閉じる
	}
};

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
					<ArrowUp size={20} />
					<Pointer size={30} />
				</>
			)}
		</span>
	</div>
);

const Volume = () => (
	<div className="fg-art fg-volume" aria-hidden="true">
		<span className="fg-slider">
			<Volume1 size={16} />
			<span className="fg-track">
				<span />
			</span>
			<Volume2 size={16} />
		</span>
		<span className="fg-row">
			<span className="fg-dot dark">
				<VolumeX size={18} />
			</span>
			<ArrowRight size={18} className="fg-arrow" />
			<span className="fg-dot">
				<Volume2 size={18} />
			</span>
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
				<I size={15} />
				<span className="fg-rx-name">{label}</span>
				<span className="num">{n}</span>
				{on && <span className="fg-plus num">+1</span>}
			</span>
		))}
	</div>
);

const Cut = () => (
	<div className="fg-art fg-cut" aria-hidden="true">
		<Dial size={112} len={240} start={30} end={62} art="#2A323D" playing={false} />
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

const FeedGuide = ({ wide }: { wide: boolean }) => {
	const [open, setOpen] = useState(() => !seen());
	const [at, setAt] = useState(0);
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const d = dialog.current;
		if (open && d && !d.open) d.showModal();
	}, [open]);

	if (!open) return null;
	const close = () => {
		markSeen();
		setOpen(false);
	};

	const steps = [
		{
			art: <Swipe wide={wide} />,
			title: wide ? "↓ キーかスクロールで、次の切り抜きへ" : "上になぞって、次の切り抜きへ",
			text: "みんなが切り抜いた曲の「いいところ」が、1つずつ流れます",
		},
		{ art: <Volume />, title: "音の大きさは、ここで", text: "最初は音なしで始まります。音量ボタンで音を出し、つまみで大きさを変えられます" },
		{ art: <Reactions />, title: "気に入ったら、札で反応", text: "カッケー！・シミル〜・アガる！・トリハダ。押すと切り抜いた人に届きます" },
		{ art: <Cut />, title: "この曲で、あなたも切り抜く", text: "同じ曲で、好きなところを「ここから」「ここまで」で切り抜けます" },
	];
	const last = at === steps.length - 1;
	const step = steps[at];

	return (
		<dialog ref={dialog} className="guide" aria-labelledby="guide-title" onClose={close} onCancel={close}>
			<div className="guide-top" />
			<div key={at} className="guide-step rise">
				{step.art}
				<h2 id="guide-title" className="guide-title">
					{step.title}
				</h2>
				<p className="guide-text">{step.text}</p>
			</div>
			<div className="guide-dots" aria-label={`${at + 1} / ${steps.length}`}>
				{steps.map((s, i) => (
					<span key={s.title} className={i === at ? "on" : ""} />
				))}
			</div>
			<button type="button" className={`btn block ${last ? "dark" : "yellow"}`} onClick={() => (last ? close() : setAt(at + 1))} autoFocus>
				{last ? "はじめる" : "次へ"}
			</button>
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
