const V4 = /(\d{1,3}(?:\.\d{1,3}){3})$/;

// 回線を見分ける鍵。IPv6 は1軒に /64（前の4つの組）が丸ごと配られ、後ろは端末が自由に変えられるので、前の4つだけで見る。
// 全部を使うと、アドレスを変えるだけで回数の制限や「同じ回線から1回」を抜けられる
export const lineOf = (ip: string) => {
	const addr = ip.trim().toLowerCase().split("%")[0];
	if (!addr.includes(":")) return addr;
	const mapped = addr.match(/^(?:0{0,4}:)*:?(?:0{0,4}:)*ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
	if (mapped) return mapped[1];
	// 末尾が IPv4 の書き方でも、組の数が合うように2つ分にしておく
	const [head, tail] = addr.replace(V4, "0:0").split("::");
	const front = head ? head.split(":") : [];
	const back = tail ? tail.split(":") : [];
	const zeros = tail === undefined ? [] : Array.from({ length: Math.max(0, 8 - front.length - back.length) }, () => "0");
	const groups = [...front, ...zeros, ...back].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, ""));
	return `${groups.join(":")}::/64`;
};
