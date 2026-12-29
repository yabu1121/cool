// D1 は1回の問い合わせに値を100個までしか渡せない。超えると文ごと失敗する
const D1_VALUES_MAX = 100;

// 1件に each 個の値を使う並びを、1回で渡せる数ずつに分ける。extra は、件数によらず文に付く値の数
export const chunksForD1 = <T>(list: T[], each: number, extra = 0): T[][] => {
	const size = Math.floor((D1_VALUES_MAX - extra) / each);
	return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
};
