import { useSyncExternalStore } from "react";

// PC の幅か（900px 以上）。並べ方そのものが変わるところで、PC とスマホの片方だけを組むのに使う
const QUERY = "(min-width: 900px)";

const subscribe = (l: () => void) => {
	const mq = window.matchMedia(QUERY);
	mq.addEventListener("change", l);
	return () => mq.removeEventListener("change", l);
};

export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);
