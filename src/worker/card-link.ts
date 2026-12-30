// 共有カードのリンクと文に要るもの。描く部品（workers-og）は重いので、ここからは読み込まない
import type { MomentKind } from "./db/schema";

// カードの柄を変えたら上げる。X などは画像を URL ごとに覚えているので、URL を変えて取り直させる。
// 置き場所の名前にも入るので、上げたら本番に出す前に npm run cards:bake で先に描いておく
export const CARD_VERSION = 4;

export const KIND_LABEL: Record<MomentKind, string> = {
	guitar: "ギターソロ",
	bass: "ベース",
	drums: "ドラム",
	lyrics: "歌詞が刺さる",
	vocal: "声",
	intro: "イントロ",
	riff: "リフ",
};

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const cut = (v: string, n: number) =>
	Array.from(v).length > n
		? `${Array.from(v)
				.slice(0, n - 1)
				.join("")}…`
		: v;

// 柄の名前は、送ったリンクの ?card= に残る。変えたり消したりすると、そのリンクは番号で決まる柄に戻る
const CARD_NAMES = ["record", "wave", "cassette", "dial", "headphones"] as const;

export type CardName = (typeof CARD_NAMES)[number];

// ?card= の値を読む。知らない名前は、指定がないのと同じにする
export const cardNameOf = (v: string | undefined) => CARD_NAMES.find((name) => name === v);

// 指定がなければ切り抜きの番号で決める。同じ切り抜きはいつ送っても同じ柄になる
export const cardFor = (id: number, card?: CardName): CardName => card ?? CARD_NAMES[id % CARD_NAMES.length];
