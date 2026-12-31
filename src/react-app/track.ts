import { deviceId } from "./api";

// 使われ方の記録。どこで帰っているかを見るためだけに使い、サーバーでは端末 ID のハッシュで数える
export type EventName =
	| "visit"
	| "feed_view"
	| "feed_complete"
	| "play_tap"
	| "play_start"
	| "play_fail"
	| "post_open"
	| "song_open"
	| "clip_mark"
	| "clip_post"
	| "share"
	| "share_open"
	| "guide"
	| "source";

type Event = { name: EventName; momentId?: number; songId?: string; detail?: string };

const NO_TRACK_KEY = "cool:no-track";
const FLUSH_MS = 10_000;
const BATCH = 40;

const queue: Event[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

// 自動操作のブラウザ（画面の確認・E2E・巡回）は数えない。開くたびに新しい端末になり、初めて来た人が増えて見えるため
const off = () => {
	if (navigator.webdriver) return true;
	try {
		return localStorage.getItem(NO_TRACK_KEY) === "1";
	} catch {
		return true;
	}
};

// ?notrack を付けて開いた端末は、自分の操作を数えないようにする
export const stopTracking = () => {
	try {
		localStorage.setItem(NO_TRACK_KEY, "1");
	} catch {
		// 保存できないときは何もしない
	}
	queue.length = 0;
};

const flush = () => {
	clearTimeout(timer);
	timer = undefined;
	if (!queue.length || off()) {
		queue.length = 0;
		return;
	}
	const body = JSON.stringify({ deviceId: deviceId(), events: queue.splice(0, BATCH) });
	const blob = new Blob([body], { type: "application/json" });
	// ページを閉じる途中でも届くように sendBeacon を先に使う
	if (!navigator.sendBeacon?.("/api/events", blob)) {
		fetch("/api/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => undefined);
	}
	if (queue.length) flush();
};

export const track = (name: EventName, props: Omit<Event, "name"> = {}) => {
	if (off()) return;
	queue.push({ name, ...props });
	if (queue.length >= BATCH) flush();
	else timer ??= setTimeout(flush, FLUSH_MS);
};

if (typeof window !== "undefined") {
	addEventListener("pagehide", flush);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") flush();
	});
}

// 開いた最初のページの種類（feed・song・clip・post・other）
export const entryOf = (path: string) => {
	if (path === "/") return "feed";
	if (path.startsWith("/songs/")) return "song";
	if (path.startsWith("/c/")) return "clip";
	if (path === "/post") return "post";
	return "other";
};

// どこから来たか。種類だけを残し、元の URL は送らない
const SOURCE_HOSTS: [string, RegExp][] = [
	["x", /^(t\.co|(.+\.)?(x|twitter)\.com)$/],
	["instagram", /^(.+\.)?instagram\.com$/],
	["youtube", /^(.+\.)?youtube\.com$/],
	["search", /^(www\.google\.[a-z.]+|search\.yahoo\.co\.jp|www\.bing\.com|duckduckgo\.com)$/],
];

// アプリの中のブラウザは、来る前のページを教えてくれないことがあるので、名乗っている名前で見分ける
const SOURCE_APPS: [string, RegExp][] = [
	["line", /\bLine\//],
	["instagram", /\bInstagram\b/],
	["x", /\bTwitter\b/],
];

const hostOf = (url: string) => {
	try {
		return new URL(url).hostname;
	} catch {
		return "";
	}
};

// サイトの中の移動と、ログインから戻ったときは null（来たことにしない）
export const sourceOf = (referrer: string, userAgent: string, ownHost: string) => {
	const host = hostOf(referrer);
	if (host && [ownHost, "cool.y4bu.net", "accounts.google.com"].includes(host)) return null;
	const app = SOURCE_APPS.find(([, name]) => name.test(userAgent));
	if (app) return app[0];
	if (!host) return "direct";
	return SOURCE_HOSTS.find(([, name]) => name.test(host))?.[0] ?? "other";
};
