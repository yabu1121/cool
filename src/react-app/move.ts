// cool.y4bu.net から転送されて来た人の、ブラウザに保存した値とログインを引き継ぐ（サーバー側は src/worker/move.ts）。
// 保存した値はドメインごとに分かれているので、最初の1回だけ cool の /app/move を通って持って来る。
// 保存した値は各ファイルが読み込みのときに読むので、main.tsx ではこのファイルをいちばん先に読み込む
const OLD_ORIGIN = "https://cool.y4bu.net";
const FROM_COOL = "#from-cool";
const MOVED_KEY = "cool:moved";
const INCOMING_KEY = "cool:incoming";

const DEVICE_KEY = "cool:device";
const TOKENS_KEY = "cool:tokens";
const LIST_KEYS = ["cool:rx", "cool:blocked", "cool:reported", "cool:agreed"];

type Saved = Record<string, string>;

const parse = <T>(raw: string | undefined, fallback: T): T => {
	try {
		return raw === undefined ? fallback : (JSON.parse(raw) as T);
	} catch {
		return fallback;
	}
};

// 書き換えるものだけを返す。先に morceau で使っていた分は消さずに足す
export const mergeSaved = (now: Saved, old: Saved): Saved => {
	const next: Saved = {};
	for (const [key, value] of Object.entries(old)) {
		if (!key.startsWith("cool:") || key === MOVED_KEY || key === INCOMING_KEY || typeof value !== "string") continue;
		let merged = now[key] ?? value;
		// 端末 ID は長く使っている方にそろえる（ログインせずに付けたリアクションが、これに結び付いている）
		if (key === DEVICE_KEY) merged = value;
		else if (key === TOKENS_KEY) merged = JSON.stringify({ ...parse<Saved>(value, {}), ...parse<Saved>(now[key], {}) });
		else if (LIST_KEYS.includes(key)) merged = JSON.stringify([...new Set([...parse<unknown[]>(now[key], []), ...parse<unknown[]>(value, [])])]);
		if (merged !== now[key]) next[key] = merged;
	}
	return next;
};

// 持って来た値を、いまある値と合わせる
const receive = () => {
	const incoming = localStorage.getItem(INCOMING_KEY);
	if (incoming === null) return;
	localStorage.removeItem(INCOMING_KEY);
	localStorage.setItem(MOVED_KEY, "1");
	for (const [key, value] of Object.entries(mergeSaved({ ...localStorage }, parse<Saved>(incoming, {})))) localStorage.setItem(key, value);
};

// 転送されて来た印を URL から消し、まだ引き継いでいなければ取りに行く。取りに行くときは true
const leaveForCool = () => {
	if (location.hash !== FROM_COOL) return false;
	const path = `${location.pathname}${location.search}`;
	history.replaceState(history.state, "", path);
	if (localStorage.getItem(MOVED_KEY)) return false;
	location.replace(`${OLD_ORIGIN}/app/move?to=${encodeURIComponent(path)}`);
	return true;
};

const run = () => {
	// 単体のテスト（Node）から読んだときは何もしない
	if (typeof window === "undefined") return false;
	try {
		receive();
		return leaveForCool();
	} catch {
		// 保存できないブラウザには、引き継ぐ先がない
		return false;
	}
};

export const leaving = run();
