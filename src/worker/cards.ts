// 共有カード（X や LINE に出る 1200×630 の画像）。ジャケットは使わず、切り抜きごとに5枚の柄から1つを選ぶ
import { ImageResponse } from "workers-og";
import logoSvg from "../../brand/cool-logo.svg?raw";
import type { MomentKind } from "./db/schema";

const NAVY = "#2A323D";
const SKY = "#7CC6EE";
const YELLOW = "#FFD84D";
const CORAL = "#FF9E7A";
const DEEP = "#1B6E9E";
const WHITE = "#FFFFFF";

export const KIND_LABEL: Record<MomentKind, string> = {
	guitar: "ギターソロ",
	bass: "ベース",
	drums: "ドラム",
	lyrics: "歌詞が刺さる",
	vocal: "声",
	intro: "イントロ",
	riff: "リフ",
};

const KIND_HOOK: Record<MomentKind, string> = {
	guitar: "このギターソロ、聴いて",
	bass: "このベース、聴いて",
	drums: "このドラム、聴いて",
	lyrics: "この歌詞、刺さる",
	vocal: "この声、聴いて",
	intro: "このイントロ、聴いて",
	riff: "このリフ、聴いて",
};

export const CATCH_COPY = ["曲のカッケー区間を", "切り抜いて共有"];

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const cut = (v: string, n: number) =>
	Array.from(v).length > n
		? `${Array.from(v)
				.slice(0, n - 1)
				.join("")}…`
		: v;

// カードの中の字。画像にする部品は &amp; などを元の字に戻さずそのまま描くので、esc は使わない。
// タグの始まりに読まれる < と > だけ、全角に替える
const plain = (v: string) => v.replace(/</g, "＜").replace(/>/g, "＞");

// 字の幅のおおよそ（半角は 0.6 文字ぶん）
const wide = (v: string) => Array.from(v).reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2000 ? 0.6 : 1), 0);

// 幅が n 文字ぶんを超えたら、入るところまでで切る
const cutWide = (v: string, n: number) => {
	if (wide(v) <= n) return v;
	let out = "";
	for (const ch of Array.from(v)) {
		if (wide(out + ch) > n - 1) break;
		out += ch;
	}
	return `${out.trimEnd()}…`;
};

const svgUri = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;
const logoUri = svgUri(logoSvg);

const playUri = (color: string) => svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="${color}"/></svg>`);

// カードの左に置く字の幅。右の絵はこの外に描く
const TEXT_WIDTH = 530;

// 1行に大きく入る曲名は1行で、長い曲名は字を小さくして折り返す
const titleSize = (v: string) => {
	const one = Math.floor(TEXT_WIDTH / Math.max(1, wide(v)));
	return one >= 46 ? Math.min(84, one) : 54;
};

// どのカードにも同じ位置に付ける、ロゴとキャッチコピーの札
const tag = () => `
<div style="position:absolute;right:36px;bottom:30px;display:flex;align-items:center;background:${WHITE};border-radius:22px;padding:8px 20px 8px 14px;">
  <img src="${logoUri}" width="104" height="66" />
  <div style="display:flex;flex-direction:column;margin-left:12px;font-family:Zen;font-size:22px;line-height:1.35;color:${NAVY};">
    <div style="display:flex;">${CATCH_COPY[0]}</div><div style="display:flex;">${CATCH_COPY[1]}</div>
  </div>
</div>`;

export type CardData = {
	id: number;
	title: string;
	artist: string;
	kind: MomentKind;
	seconds: number;
	endSeconds: number;
	durationMs: number | null;
	// 指定された柄
	card?: CardName;
};

type Font = { name: string; family: string; weight: number };

// 切り抜いた区間（曲の全体を 0〜1 としたときの始まりと終わり）
type Span = [number, number];
type Template = {
	back: string;
	ink: string;
	// 右の絵。カードと同じ 1200×630 の座標で描き、区間のところだけ色を変える。null は区間のない曲のカード
	art: (span: Span | null) => string;
};

const ZEN: Font = { name: "Zen", family: "Zen+Maru+Gothic", weight: 700 };
const ZEN_BLACK: Font = { name: "ZenBlack", family: "Zen+Maru+Gothic", weight: 900 };
const QUICK: Font = { name: "Quicksand", family: "Quicksand", weight: 700 };

const FONTS = [ZEN, ZEN_BLACK, QUICK];

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// n 個に分けたうち、区間に入るもの。短い区間でも見えるように min 個は光らせる
const lit = (span: Span | null, n: number, min: number) => {
	if (!span) return () => false;
	const count = Math.max(min, Math.round((span[1] - span[0]) * n));
	const from = Math.min(n - count, Math.floor(span[0] * n));
	return (i: number) => i >= from && i < from + count;
};

const record: Template = {
	back: SKY,
	ink: NAVY,
	art: (span) => {
		const c = 2 * Math.PI * 215;
		// 見えている左側に区間が来るように回す
		const turn = span ? 270 - ((span[0] + span[1]) / 2) * 360 : 0;
		const arc = span
			? `<circle cx="245" cy="245" r="215" fill="none" stroke="${YELLOW}" stroke-width="30" stroke-linecap="round" stroke-dasharray="${Math.max(40, (span[1] - span[0]) * c).toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-span[0] * c).toFixed(1)}" transform="rotate(-90 245 245)"/>`
			: "";
		const grooves = [190, 160, 130].map((r) => `<circle cx="245" cy="245" r="${r}" fill="none" stroke="#3A4452" stroke-width="2"/>`).join("");
		return `<g transform="translate(640 -95) scale(1.673) rotate(${turn.toFixed(1)} 245 245)"><circle cx="245" cy="245" r="240" fill="${NAVY}"/>${grooves}${arc}<circle cx="245" cy="245" r="96" fill="${YELLOW}"/><circle cx="245" cy="245" r="14" fill="${SKY}"/></g>`;
	},
};

const wave: Template = {
	back: NAVY,
	ink: WHITE,
	art: (span) => {
		const heights = [184, 266, 124, 326, 162, 330, 270, 250, 370, 150, 384, 170, 332, 210];
		const on = lit(span, heights.length, 3);
		return heights
			.map((base, i) => {
				const h = on(i) ? Math.min(470, base + 100) : base;
				return `<rect x="${655 + i * 39}" y="${275 - h / 2}" width="22" height="${h}" rx="11" fill="${on(i) ? YELLOW : "#4A5868"}"/>`;
			})
			.join("");
	},
};

const cassette: Template = {
	back: CORAL,
	ink: NAVY,
	art: (span) => {
		const reel = (x: number) =>
			`<circle cx="${x}" cy="240" r="50" fill="${WHITE}"/>${range(6)
				.map((k) => `<rect x="${x - 7}" y="196" width="14" height="22" rx="4" fill="${NAVY}" transform="rotate(${k * 60} ${x} 240)"/>`)
				.join("")}`;
		const width = span ? Math.max(30, (span[1] - span[0]) * 124) : 0;
		const left = span ? Math.min(124 - width, span[0] * 124) : 0;
		const part = span ? `<rect x="${(318 + left).toFixed(1)}" y="206" width="${width.toFixed(1)}" height="68" rx="8" fill="${YELLOW}"/>` : "";
		return `<g transform="translate(640 24) rotate(-8 380 250)"><rect x="20" y="20" width="720" height="450" rx="36" fill="${NAVY}"/><rect x="64" y="62" width="632" height="290" rx="20" fill="${WHITE}"/><rect x="64" y="110" width="632" height="26" fill="${YELLOW}"/><rect x="150" y="166" width="460" height="148" rx="74" fill="${NAVY}"/><circle cx="224" cy="240" r="66" fill="${YELLOW}"/>${reel(224)}${reel(536)}<rect x="318" y="206" width="124" height="68" rx="8" fill="${WHITE}"/>${part}<path d="M190 470 L222 392 H538 L570 470Z" fill="#3D4857"/><circle cx="290" cy="436" r="13" fill="${CORAL}"/><circle cx="470" cy="436" r="13" fill="${CORAL}"/></g>`;
	},
};

const dial: Template = {
	back: YELLOW,
	ink: NAVY,
	art: (span) => {
		const on = lit(span, 31, 4);
		const angle = (i: number) => -140 + (i * 280) / 30;
		const ticks = range(31)
			.map((i) =>
				on(i)
					? `<rect x="381" y="28" width="18" height="66" rx="6" fill="${WHITE}" transform="rotate(${angle(i).toFixed(1)} 390 390)"/>`
					: `<rect x="384" y="42" width="12" height="44" rx="6" fill="${NAVY}" transform="rotate(${angle(i).toFixed(1)} 390 390)"/>`,
			)
			.join("");
		// 針は区間の始まりを指す
		const start = range(31).find(on) ?? 15;
		return `<g transform="translate(610 -20) scale(0.897)">${ticks}<circle cx="390" cy="390" r="262" fill="${NAVY}"/><circle cx="390" cy="390" r="206" fill="#3A4452"/><rect x="378" y="146" width="24" height="130" rx="12" fill="${YELLOW}" transform="rotate(${angle(start).toFixed(1)} 390 390)"/></g>`;
	},
};

const headphones: Template = {
	back: DEEP,
	ink: WHITE,
	art: (span) => {
		const at = (p: number) => {
			const rad = Math.PI * (1 + p);
			return `${(330 + 235 * Math.cos(rad)).toFixed(1)} ${(300 + 235 * Math.sin(rad)).toFixed(1)}`;
		};
		const size = span ? Math.max(0.14, span[1] - span[0]) : 0;
		const from = span ? Math.min(1 - size, span[0]) : 0;
		const part = span ? `<path d="M${at(from)} A235 235 0 0 1 ${at(from + size)}" stroke="${YELLOW}" stroke-width="30"/>` : "";
		const cup = (x: number, pad: number, line: number) =>
			`<rect x="${x - 52}" y="292" width="104" height="216" rx="50" fill="${NAVY}"/><rect x="${x + pad}" y="306" width="44" height="188" rx="22" fill="${WHITE}"/><rect x="${x + line}" y="352" width="20" height="96" rx="10" fill="#3D4857"/>`;
		return `<g transform="translate(618 2) rotate(10 330 300)" fill="none" stroke-linecap="round"><path d="M95 340 V300 A235 235 0 0 1 565 300 V340" stroke="${NAVY}" stroke-width="58"/>${part}${cup(95, 34, -28)}${cup(565, -78, 8)}</g>`;
	},
};

const row = (style: string, inner: string) => `<div style="display:flex;${style}">${inner}</div>`;

type Words = { hook: string; title: string; artist: string; foot: string };

const layout = (t: Template, span: Span | null, w: Words) => {
	const title = plain(cutWide(w.title, 24));
	const art = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${t.art(span)}</svg>`);
	return `
<div style="display:flex;width:1200px;height:630px;background:${t.back};position:relative;color:${t.ink};font-family:Zen;">
  <img src="${art}" width="1200" height="630" style="position:absolute;left:0;top:0;" />
  <div style="display:flex;flex-direction:column;position:absolute;left:68px;top:60px;width:${TEXT_WIDTH}px;">
    ${row("font-family:ZenBlack;font-size:46px;line-height:1.2;", w.hook)}
    ${row(`width:${TEXT_WIDTH}px;font-family:ZenBlack;font-size:${titleSize(title)}px;line-height:1.18;margin-top:44px;`, title)}
    ${row("font-size:34px;line-height:1.3;margin-top:14px;", plain(cutWide(w.artist, 15)))}
  </div>
  <div style="display:flex;align-items:center;position:absolute;left:68px;bottom:52px;background:${WHITE};color:${NAVY};border-radius:999px;padding:8px 28px 8px 20px;font-size:34px;">${w.foot}</div>
  ${tag()}
</div>`;
};

// 名前は、送ったリンクの ?card= に残る。変えたり消したりすると、そのリンクは番号で決まる柄に戻る
const TEMPLATES = { record, wave, cassette, dial, headphones };

export type CardName = keyof typeof TEMPLATES;

const CARD_NAMES = Object.keys(TEMPLATES) as CardName[];

// ?card= の値を読む。知らない名前は、指定がないのと同じにする
export const cardNameOf = (v: string | undefined) => CARD_NAMES.find((name) => name === v);

// 指定がなければ切り抜きの番号で決める。同じ切り抜きはいつ送っても同じ柄になる
const pickTemplate = (id: number, card?: CardName) => TEMPLATES[card ?? CARD_NAMES[id % CARD_NAMES.length]];

const fontCache = new Map<string, ArrayBuffer>();

const loadFont = async (f: Font, text: string) => {
	const key = `${f.family}:${f.weight}:${text}`;
	const hit = fontCache.get(key);
	if (hit) return hit;
	const css = await fetch(`https://fonts.googleapis.com/css2?family=${f.family}:wght@${f.weight}&text=${encodeURIComponent(text)}`).then((r) => r.text());
	const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
	if (!url) throw new Error(`font ${f.family}`);
	const data = await fetch(url).then((r) => r.arrayBuffer());
	if (fontCache.size > 80) fontCache.clear();
	fontCache.set(key, data);
	return data;
};

// HTML から字だけを取り出し、フォントに含める字にする
const glyphs = (html: string) => {
	const text = html.replace(/<[^>]*>/g, "").replace(/[ \t\r\n]+/g, "");
	return Array.from(new Set(Array.from(`${text}0123456789:–-`))).join("");
};

const render = async (html: string) => {
	const text = glyphs(html);
	const datas = await Promise.all(FONTS.map((f) => loadFont(f, text)));
	return new ImageResponse(html, {
		width: 1200,
		height: 630,
		fonts: FONTS.map((f, i) => ({ name: f.name, data: datas[i], weight: 400 as const, style: "normal" as const })),
	});
};

export const momentCard = (d: CardData) => {
	// 曲の長さが分からないときは、区間の少し先までか、4分の長いほうとみなす
	const total = d.durationMs ? d.durationMs / 1000 : Math.max(d.endSeconds + 30, 240);
	const span: Span = [Math.min(0.98, d.seconds / total), Math.min(1, d.endSeconds / total)];
	const time = `<img src="${playUri(NAVY)}" width="34" height="34" style="margin-right:10px;" /><span style="font-family:Quicksand;">${clock(d.seconds)}–${clock(d.endSeconds)}</span>`;
	return render(layout(pickTemplate(d.id, d.card), span, { hook: KIND_HOOK[d.kind], title: d.title, artist: d.artist, foot: time }));
};

// 曲のページのカード。区間がないので、光るところのないレコードを出す
export const songCard = (o: { title: string; artist: string; count: number }) =>
	render(
		layout(record, null, {
			hook: "みんなの切り抜き",
			title: o.title,
			artist: o.artist,
			foot: `<span style="font-family:Quicksand;margin-right:8px;">${o.count}</span>件`,
		}),
	);
