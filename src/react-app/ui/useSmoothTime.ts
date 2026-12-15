import { useEffect, useRef, useState } from "react";

// 少しのずれは、次の位置が来るまでの間に速さを変えて追いつく（戻って見えないように）。これより大きいずれは、その場へ移す
const DRIFT = 0.4;
// 位置が来なくなったとき（読み込み中など）に、先へ進めすぎない
const AHEAD = 0.6;

/**
 * プレーヤーの再生位置（間をあけて届く）を、毎フレームなめらかに動かした値にする。
 * 流れている間は、届いた位置から経った時間ぶん進め（線形に補間）、requestAnimationFrame で描き直す。
 * 止めたとき・シークしたとき（大きく飛んだとき）は、すぐその位置に合わせる。
 * jump を変えると、ずれが小さくてもその場へ合わせる（押したりなぞったりして動かしたとき）
 */
export const useSmoothTime = (now: number, playing: boolean, jump = 0) => {
	const [shown, setShown] = useState(now);
	const base = useRef({ t: now, at: 0, rate: 1, sample: now, jump });

	// 位置が届いたとき
	useEffect(() => {
		const b = base.current;
		const at = performance.now();
		const predicted = b.at ? b.t + ((at - b.at) / 1000) * b.rate : now;
		const diff = now - predicted;
		if (!playing || !b.at || Math.abs(diff) > DRIFT || jump !== b.jump) {
			base.current = { t: now, at, rate: 1, sample: now, jump };
			setShown(now);
			return;
		}
		// 今の見た目から続けて、次の 0.25 秒でずれを埋める速さにする
		base.current = { t: predicted, at, rate: Math.min(1.6, Math.max(0.4, 1 + diff / 0.25)), sample: now, jump };
	}, [now, playing, jump]);

	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		const step = () => {
			const b = base.current;
			const t = b.t + ((performance.now() - b.at) / 1000) * b.rate;
			setShown(Math.min(t, b.sample + AHEAD));
			frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [playing]);

	return playing ? shown : now;
};
