import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (l: () => void) => {
	const mq = window.matchMedia(QUERY);
	mq.addEventListener("change", l);
	return () => mq.removeEventListener("change", l);
};

// 動きを減らす設定のときは、回転・3D・ばねを止める
export const useReduced = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);

// ばねに近い動き（少し行きすぎて戻る）。iOS の spring(response: 0.55, dampingFraction: 0.82) に寄せた
export const SPRING = "cubic-bezier(0.32, 1.25, 0.5, 1)";

/**
 * 盤を from から to へ飛ばす（FLIP）。from の見た目を写した盤を画面の上に置き、to の位置まで動かして消す。
 * 棚は横スクロールで切り取られているので、盤そのものではなく写しを飛ばす
 */
export const fly = (from: { rect: DOMRect; node: HTMLElement }, to: Element, ms = 560): Promise<void> => {
	const end = to.getBoundingClientRect();
	const start = from.rect;
	if (!end.width || !start.width) return Promise.resolve();
	const ghost = from.node.cloneNode(true) as HTMLElement;
	ghost.removeAttribute("id");
	ghost.classList.add("vinyl-ghost");
	Object.assign(ghost.style, {
		position: "fixed",
		left: `${end.left}px`,
		top: `${end.top}px`,
		width: `${end.width}px`,
		height: `${end.height}px`,
		margin: "0",
		zIndex: "60",
		visibility: "visible",
		transformOrigin: "0 0",
		pointerEvents: "none",
	});
	document.body.appendChild(ghost);
	const dx = start.left - end.left;
	const dy = start.top - end.top;
	const s = start.width / end.width;
	const anim = ghost.animate(
		[
			{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, filter: "drop-shadow(0 4px 6px rgba(0,0,0,.25))" },
			{ transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 30}px) scale(${(s + 1) / 2})`, filter: "drop-shadow(0 18px 18px rgba(0,0,0,.3))", offset: 0.55 },
			{ transform: "none", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.2))" },
		],
		{ duration: ms, easing: SPRING },
	);
	return anim.finished.then(
		() => ghost.remove(),
		() => ghost.remove(),
	);
};
