import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { songLength } from "../../api";
import { bigArt, type Rec } from "./records";
import Vinyl from "./Vinyl";

type Props = {
	recs: Rec[];
	wide: boolean;
	focus: number;
	onFocus: (i: number) => void;
	/** 真ん中の1枚を押したとき。盤の要素（飛ばす元）も渡す */
	onPut: (rec: Rec, disc: HTMLElement) => void;
	/** プレーヤーに乗っている（か飛んでいる）盤は、ジャケットから抜いておく */
	hiddenKey: string | null;
	reduced: boolean;
	/** ←→ キーでめくるか（ほかの画面を出しているときは止める） */
	keys: boolean;
	dim?: boolean;
};

// 1枚ぶんの送り幅。ジャケットはこれより大きく、となりと重なる
const STEP = { wide: 150, narrow: 112 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// 棚（クレート）。ジャケットを横に並べ、真ん中の1枚は正面、両隣は奥へ傾けて重ねる。
// 横にスクロールしてめくる（スマホはなぞる、PC はホイールと ←→ キー）。真ん中の1枚は右から黒い盤がのぞく
const Crate = ({ recs, wide, focus, onFocus, onPut, hiddenKey, reduced, keys, dim = false }: Props) => {
	const box = useRef<HTMLDivElement>(null);
	const slots = useRef<(HTMLDivElement | null)[]>([]);
	const focusRef = useRef(focus);
	// キーを続けて押したとき、スクロールが着く前でも次の1枚へ進めるように、行き先を覚えておく
	const target = useRef<number | null>(null);
	const step = wide ? STEP.wide : STEP.narrow;

	// スクロールの位置から、1枚ずつの「真ん中からのずれ」を出し、傾き・大きさ・薄さを決める
	const layout = useCallback(() => {
		const el = box.current;
		if (!el) return;
		const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
		let best = 0;
		let bestD = Infinity;
		slots.current.forEach((slot, i) => {
			if (!slot) return;
			const p = (slot.offsetLeft - pad - el.scrollLeft) / step;
			const a = Math.min(Math.abs(p), 2);
			const turn = a <= 1 ? 48 * a : 48 + 7 * (a - 1);
			const rot = reduced ? 0 : -Math.sign(p) * turn;
			const sleeve = slot.firstElementChild as HTMLElement | null;
			if (sleeve) {
				sleeve.style.transform = `perspective(600px) rotateY(${rot.toFixed(2)}deg) scale(${(1 - 0.12 * a).toFixed(3)})`;
				sleeve.style.opacity = (1 - 0.2 * a).toFixed(3);
				sleeve.style.setProperty("--f", clamp(1 - Math.abs(p), 0, 1).toFixed(3));
			}
			slot.style.zIndex = String(100 - Math.round(Math.abs(p) * 10));
			if (Math.abs(p) < bestD) {
				bestD = Math.abs(p);
				best = i;
			}
		});
		if (best === target.current) target.current = null;
		if (best !== focusRef.current) {
			focusRef.current = best;
			onFocus(best);
		}
	}, [step, reduced, onFocus]);

	const goTo = useCallback(
		(i: number, smooth = true) => {
			const el = box.current;
			const slot = slots.current[i];
			if (!el || !slot) return;
			const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
			el.scrollTo({ left: slot.offsetLeft - pad, behavior: smooth && !reduced ? "smooth" : "auto" });
		},
		[reduced],
	);

	// 出たときは、前に見ていた1枚を真ん中に（読み直して中身が同じなら、めくった位置を保つ）
	const order = recs.map((r) => r.key).join(",");
	// 開発版の React は出たときの処理を2回走らせ、2回目がキーより後に来ることがあるので、並びが同じなら位置は動かさない
	const placedFor = useRef("");
	useLayoutEffect(() => {
		const at = `${order}|${wide}`;
		if (placedFor.current !== at) {
			placedFor.current = at;
			focusRef.current = focus;
			goTo(focus, false);
		}
		layout();
		// oxlint-disable-next-line react/exhaustive-deps -- 並びが変わったときだけ合わせ直す
	}, [order, wide]);

	useEffect(() => {
		const el = box.current;
		if (!el) return;
		let frame = 0;
		const onScroll = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(layout);
		};
		// 縦のホイールも横にめくる（端まで来たら、ページのスクロールに任せる）
		const onWheel = (e: WheelEvent) => {
			if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
			const max = el.scrollWidth - el.clientWidth;
			if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max - 1)) return;
			e.preventDefault();
			el.scrollLeft += e.deltaY;
		};
		// めくっている途中で配置が変わる（文字の読み込みなど）と、ブラウザが近い1枚へ吸い付け直して止めることがある。
		// 止まったときに行き先へ着いていなければ、もう一度送る
		let retries = 0;
		const onEnd = () => {
			const want = target.current;
			if (want === null || want === focusRef.current || retries >= 3) {
				retries = 0;
				target.current = null;
				return;
			}
			retries += 1;
			goTo(want);
		};
		el.addEventListener("scroll", onScroll, { passive: true });
		el.addEventListener("scrollend", onEnd);
		el.addEventListener("wheel", onWheel, { passive: false });
		window.addEventListener("resize", onScroll);
		return () => {
			cancelAnimationFrame(frame);
			el.removeEventListener("scroll", onScroll);
			el.removeEventListener("scrollend", onEnd);
			el.removeEventListener("wheel", onWheel);
			window.removeEventListener("resize", onScroll);
		};
	}, [layout, goTo]);

	// 出たらすぐにキーを受ける（描かれたあとに付けると、すぐ押したキーを取りこぼす）
	useLayoutEffect(() => {
		if (!keys) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || typing(e.target) || document.querySelector("dialog[open]")) return;
			if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
			e.preventDefault();
			const next = clamp((target.current ?? focusRef.current) + (e.key === "ArrowRight" ? 1 : -1), 0, recs.length - 1);
			target.current = next;
			goTo(next);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [keys, goTo, recs.length]);

	return (
		<div ref={box} className={`crate ${dim ? "dim" : ""}`} role="group" aria-label="棚" aria-roledescription="棚">
			{recs.map((r, i) => {
				const first = i === 0 || recs[i - 1].month !== r.month;
				const on = i === focus;
				return (
					<div
						key={r.key}
						ref={(el) => {
							slots.current[i] = el;
						}}
						className={`crate-slot ${first ? "first" : ""}`}
					>
						<button
							type="button"
							className={`sleeve ${on ? "on" : ""}`}
							aria-label={on ? `${r.song.title} をプレーヤーに乗せる` : `${r.song.title} を見る`}
							aria-current={on ? "true" : undefined}
							onClick={(e) => {
								if (!on) return goTo(i);
								const disc = e.currentTarget.querySelector<HTMLElement>(".sleeve-disc");
								if (disc) onPut(r, disc);
							}}
						>
							<Vinyl
								className="sleeve-disc"
								size={wide ? 188 : 141}
								art={bigArt(r.song.artworkUrl)}
								arc={{ start: r.top.seconds, end: r.top.endSeconds, len: songLength(r.song) }}
								style={{ visibility: hiddenKey === r.key ? "hidden" : undefined }}
							/>
							<span className="sleeve-jacket">
								{r.song.artworkUrl ? (
									<img src={bigArt(r.song.artworkUrl) ?? ""} alt="" draggable={false} />
								) : (
									<span className="sleeve-blank">{r.song.title}</span>
								)}
							</span>
							{r.mine && <span className="num my-cut">MY CUT</span>}
						</button>
						{first && (
							<span className={`crate-divider ${r.shelf ? "shelf" : ""}`} aria-hidden="true">
								{r.shelf ? (
									// 自分の棚は、棚の名前を縦書きで
									<span className="crate-shelf-name">{r.shelf.name}</span>
								) : (
									<>
										<span className="num">{r.monthLabel}</span>
										<span>月</span>
									</>
								)}
							</span>
						)}
					</div>
				);
			})}
		</div>
	);
};

export default Crate;
