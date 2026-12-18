import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// これだけ引っぱって離すと読み直す（指の動きの半分だけ印が降りる）
const TRIGGER = 64;
const MAX = 110;
// 読み直しが早く終わっても、回る印を少しは見せる（一瞬で消えると、読み直したか分からない）
const MIN_SPIN = 600;

type Props = {
	onRefresh: () => Promise<unknown>;
	/** なぞる場所。渡さなければページ全体 */
	scroller?: () => HTMLElement | null;
	enabled?: boolean;
};

const topOf = (el: HTMLElement | null) => (el ? el.scrollTop : (document.scrollingElement?.scrollTop ?? window.scrollY));

// スマホのブラウザで、いちばん上から下に引っぱると、上に回る印が出て読み直す（X のような形）。PC では使わない
const PullToRefresh = ({ onRefresh, scroller, enabled = true }: Props) => {
	const [pull, setPull] = useState(0);
	const [busy, setBusy] = useState(false);
	// 指で引っぱっている間は印を指に付け、離したら戻す動きを付ける
	const [dragging, setDragging] = useState(false);
	const start = useRef<{ y: number; x: number } | null>(null);
	const pulling = useRef(false);
	const pullRef = useRef(0);
	const busyRef = useRef(false);
	const refreshRef = useRef(onRefresh);
	useEffect(() => {
		refreshRef.current = onRefresh;
	});

	useEffect(() => {
		if (!enabled) return;
		const target: HTMLElement | Window = scroller?.() ?? window;
		const el = scroller?.() ?? null;
		const set = (v: number) => {
			pullRef.current = v;
			setPull(v);
		};
		const down = (e: TouchEvent) => {
			if (busyRef.current || e.touches.length !== 1 || topOf(el) > 0) {
				start.current = null;
				return;
			}
			start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
			pulling.current = false;
		};
		const move = (e: TouchEvent) => {
			const s = start.current;
			if (!s) return;
			const dy = e.touches[0].clientY - s.y;
			const dx = e.touches[0].clientX - s.x;
			// 上へなぞった・横へなぞったときは、いつものスクロールに任せる
			if (!pulling.current && (dy <= 4 || Math.abs(dx) > dy || topOf(el) > 0)) {
				if (dy < 0 || Math.abs(dx) > Math.abs(dy)) start.current = null;
				return;
			}
			if (!pulling.current) setDragging(true);
			pulling.current = true;
			if (e.cancelable) e.preventDefault();
			set(Math.min(MAX, Math.max(0, dy * 0.5)));
		};
		const up = async () => {
			const was = pulling.current;
			start.current = null;
			pulling.current = false;
			if (!was) return;
			setDragging(false);
			if (pullRef.current < TRIGGER) return set(0);
			busyRef.current = true;
			setBusy(true);
			set(TRIGGER * 0.8);
			const began = Date.now();
			await refreshRef.current().catch(() => undefined);
			await new Promise((r) => setTimeout(r, Math.max(0, MIN_SPIN - (Date.now() - began))));
			busyRef.current = false;
			setBusy(false);
			set(0);
		};
		target.addEventListener("touchstart", down as EventListener, { passive: true });
		target.addEventListener("touchmove", move as EventListener, { passive: false });
		target.addEventListener("touchend", up as EventListener);
		target.addEventListener("touchcancel", up as EventListener);
		return () => {
			target.removeEventListener("touchstart", down as EventListener);
			target.removeEventListener("touchmove", move as EventListener);
			target.removeEventListener("touchend", up as EventListener);
			target.removeEventListener("touchcancel", up as EventListener);
		};
	}, [enabled, scroller]);

	if (!enabled) return null;
	const shown = pull > 0 || busy;
	return (
		<div
			className={`ptr ${shown ? "shown" : ""} ${busy ? "busy" : ""} ${pull >= TRIGGER && !busy ? "ready" : ""} ${dragging ? "" : "settle"}`}
			style={{ transform: `translate(-50%, ${pull - 44}px)` }}
			// 見た目だけの印（読み直したものは、そのまま画面に出る）。ページのほかの知らせとぶつからないように、読み上げには出さない
			aria-hidden="true"
		>
			<span className="ptr-icon" style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }}>
				<RefreshCw size={18} strokeWidth={2.6} aria-hidden="true" />
			</span>
		</div>
	);
};

export default PullToRefresh;
