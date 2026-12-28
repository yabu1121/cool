// 共有カード（X や LINE に出る 1200×630 の画像）。ジャケットは使わず、切り抜きごとに10枚の柄から1つを選ぶ
import { ImageResponse } from "workers-og";
import logoSvg from "../../brand/cool-logo.svg?raw";
import type { MomentKind } from "./db/schema";

const NAVY = "#2A323D";
const SKY = "#7CC6EE";
const YELLOW = "#FFD84D";
const GRAY = "#4A5563";

export const KIND_LABEL: Record<MomentKind, string> = {
	guitar: "ギターソロ",
	bass: "ベース",
	drums: "ドラム",
	lyrics: "歌詞が刺さる",
	vocal: "声",
	intro: "イントロ",
	riff: "リフ",
	chorus: "サビ",
};

// 文の中で使う短い呼び方（「1:02の歌詞が頭から離れない」など）
const KIND_NOUN: Record<MomentKind, string> = { ...KIND_LABEL, lyrics: "歌詞" };

const KIND_HOOK: Record<MomentKind, string> = {
	guitar: "このギターソロ、聴いて",
	bass: "このベース、聴いて",
	drums: "このドラム、聴いて",
	lyrics: "この歌詞、刺さる",
	vocal: "この声、聴いて",
	intro: "このイントロ、聴いて",
	riff: "このリフ、聴いて",
	chorus: "このサビ、聴いて",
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

// 字の幅のおおよそ（半角は 0.6 文字ぶん）
const wide = (v: string) => Array.from(v).reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2000 ? 0.6 : 1), 0);
const fit = (v: string, width: number, max: number, min = 24) => Math.max(min, Math.min(max, Math.floor(width / Math.max(1, wide(v)))));

const svgUri = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;
const logoUri = svgUri(logoSvg);

const playUri = (color: string) => svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="${color}"/></svg>`);

// レコード。切り抜いた区間を黄色の弧で示す
const recordUri = (seg: [number, number] | null, label: string, hole: string) => {
	const c = 2 * Math.PI * 215;
	// 見えている左側に区間が来るように回す
	const turn = seg ? 270 - ((seg[0] + seg[1]) / 2) * 360 : 0;
	const arc = seg
		? `<circle cx="245" cy="245" r="215" fill="none" stroke="${YELLOW}" stroke-width="30" stroke-linecap="round" stroke-dasharray="${Math.max(40, (seg[1] - seg[0]) * c).toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-seg[0] * c).toFixed(1)}" transform="rotate(-90 245 245)"/>`
		: "";
	return svgUri(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 490 490"><g transform="rotate(${turn.toFixed(1)} 245 245)"><circle cx="245" cy="245" r="240" fill="${NAVY}"/><circle cx="245" cy="245" r="190" fill="none" stroke="#3A4452" stroke-width="2"/><circle cx="245" cy="245" r="160" fill="none" stroke="#3A4452" stroke-width="2"/>${arc}<circle cx="245" cy="245" r="100" fill="${label}"/><circle cx="245" cy="245" r="14" fill="${hole}"/></g></svg>`,
	);
};

const meterUri = svgUri(
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 320"><path d="M40 290 A240 240 0 0 1 120 110" fill="none" stroke="${SKY}" stroke-width="46"/><path d="M120 110 A240 240 0 0 1 400 90" fill="none" stroke="${YELLOW}" stroke-width="46"/><path d="M400 90 A240 240 0 0 1 520 290" fill="none" stroke="#FF9E7A" stroke-width="46"/><path d="M17 290 A263 263 0 0 1 543 290" fill="none" stroke="${NAVY}" stroke-width="6"/><line x1="280" y1="290" x2="556" y2="250" stroke="${NAVY}" stroke-width="12" stroke-linecap="round"/><circle cx="280" cy="290" r="26" fill="${NAVY}"/></svg>`,
);

const smallRecordUri = svgUri(
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="${NAVY}"/><circle cx="50" cy="50" r="20" fill="${YELLOW}"/><circle cx="50" cy="50" r="4" fill="#FFE3D6"/></svg>`,
);

// どのカードにも同じ位置に付ける、ロゴとキャッチコピーの札
const tag = () => `
<div style="position:absolute;right:36px;bottom:30px;display:flex;align-items:center;background:#FFFFFF;border:5px solid ${SKY};border-radius:22px;padding:6px 18px 6px 12px;">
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
	createdAt: Date;
};

type View = {
	t: string;
	a: string;
	k: string;
	kn: string;
	hook: string;
	s: string;
	e: string;
	p0: number;
	p1: number;
	dur: string;
	date: string;
};

// 切り抜いた日（日本時間）を令和の年で書く
const reiwa = (at: Date) => {
	const jst = new Date(at.getTime() + 9 * 3600 * 1000);
	return `令和${jst.getUTCFullYear() - 2018}年${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日`;
};

const view = (d: CardData): View => {
	const total = d.durationMs ? d.durationMs / 1000 : Math.max(d.endSeconds + 30, 240);
	return {
		t: esc(cut(d.title, 20)),
		a: esc(cut(d.artist, 24)),
		k: KIND_LABEL[d.kind],
		kn: KIND_NOUN[d.kind],
		hook: KIND_HOOK[d.kind],
		s: clock(d.seconds),
		e: clock(d.endSeconds),
		p0: Math.min(0.98, d.seconds / total),
		p1: Math.min(1, d.endSeconds / total),
		dur: clock(total),
		date: reiwa(d.createdAt),
	};
};

type Font = { name: string; family: string; weight: number };
type Template = { fonts: Font[]; html: (v: View) => string };

const ZEN: Font = { name: "Zen", family: "Zen+Maru+Gothic", weight: 700 };
const ZEN_BLACK: Font = { name: "ZenBlack", family: "Zen+Maru+Gothic", weight: 900 };
const QUICK: Font = { name: "Quicksand", family: "Quicksand", weight: 700 };

const row = (style: string, inner: string) => `<div style="display:flex;${style}">${inner}</div>`;

const recordCard: Template = {
	fonts: [ZEN, ZEN_BLACK, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:${SKY};position:relative;color:${NAVY};font-family:Zen;">
  <img src="${recordUri([v.p0, v.p1], YELLOW, SKY)}" width="780" height="780" style="position:absolute;left:700px;top:-75px;" />
  <div style="display:flex;flex-direction:column;justify-content:center;position:absolute;left:72px;top:60px;width:600px;height:400px;">
    ${row(`font-family:ZenBlack;font-size:${fit(v.k, 580, 96)}px;line-height:1.05;`, v.k)}
    ${row(`font-size:${fit(v.t, 580, 56)}px;line-height:1.2;margin-top:14px;`, v.t)}
    ${row(`font-size:32px;margin-top:10px;`, v.a)}
  </div>
  <div style="display:flex;align-items:center;position:absolute;left:72px;bottom:56px;background:#FFFFFF;border-radius:999px;padding:8px 28px 8px 20px;font-family:Quicksand;font-size:34px;">
    <img src="${playUri(NAVY)}" width="34" height="34" style="margin-right:10px;" />${v.s}–${v.e}
  </div>
  ${tag()}
</div>`,
};

const chatCard: Template = {
	fonts: [ZEN, ZEN_BLACK, QUICK],
	html: (v) => {
		const bubble = (side: "left" | "right", bg: string, inner: string) =>
			`<div style="display:flex;align-self:${side === "left" ? "flex-start" : "flex-end"};background:${bg};border:5px solid ${NAVY};border-radius:${side === "left" ? "40px 40px 40px 8px" : "40px 40px 8px 40px"};padding:14px 36px;font-family:ZenBlack;font-size:54px;">${inner}</div>`;
		return `
<div style="display:flex;flex-direction:column;justify-content:space-between;width:1200px;height:630px;box-sizing:border-box;padding:44px 72px;background:#E8F4FB;position:relative;color:${NAVY};font-family:Zen;">
  <div style="display:flex;flex-direction:column;">
    ${bubble("left", "#FFFFFF", "ここ聴いて")}
    <div style="display:flex;height:20px;"></div>
    ${bubble("right", YELLOW, `<span style="font-family:Quicksand;margin-right:14px;">${v.s}</span>から？`)}
    <div style="display:flex;height:20px;"></div>
    ${bubble("left", "#FFFFFF", `そう、${v.kn}`)}
  </div>
  <div style="display:flex;flex-direction:column;">
    ${row(`font-size:${fit(v.t, 640, 48)}px;line-height:1.2;`, v.t)}
    ${row(`font-size:28px;color:${GRAY};`, v.a)}
  </div>
  ${tag()}
</div>`;
	},
};

const meterCard: Template = {
	fonts: [ZEN, ZEN_BLACK, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:#FFFFFF;position:relative;color:${NAVY};font-family:Zen;">
  <div style="display:flex;position:absolute;left:64px;top:48px;width:560px;justify-content:center;font-family:ZenBlack;font-size:40px;">思わず音量を上げた</div>
  <img src="${meterUri}" width="560" height="320" style="position:absolute;left:64px;top:118px;" />
  <div style="display:flex;position:absolute;left:134px;top:470px;transform:rotate(-8deg);background:${YELLOW};border:6px solid ${NAVY};border-radius:12px;padding:4px 22px;font-family:ZenBlack;font-size:54px;">もう一回</div>
  <div style="display:flex;flex-direction:column;position:absolute;left:676px;top:80px;width:470px;">
    <div style="display:flex;align-self:flex-start;background:${YELLOW};border:5px solid ${NAVY};border-radius:999px;padding:4px 26px;font-family:ZenBlack;font-size:${fit(v.k, 400, 46)}px;">${v.k}</div>
    ${row("font-family:Quicksand;font-size:52px;margin-top:18px;", `${v.s}–${v.e}`)}
    ${row(`font-size:${fit(v.t, 470, 50)}px;line-height:1.2;margin-top:18px;`, v.t)}
    ${row(`font-size:28px;color:${GRAY};margin-top:6px;`, v.a)}
  </div>
  ${tag()}
</div>`,
};

const bubbleCard: Template = {
	fonts: [ZEN, ZEN_BLACK, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:#FFE3D6;position:relative;color:${NAVY};font-family:Zen;">
  <div style="display:flex;position:absolute;left:72px;top:56px;background:#FFFFFF;border:6px solid ${NAVY};border-radius:48px;padding:36px 56px;font-family:ZenBlack;font-size:${fit(v.hook, 900, 100)}px;line-height:1.1;">${v.hook}</div>
  <div style="display:flex;position:absolute;left:150px;top:${56 + 36 * 2 + Math.round(fit(v.hook, 900, 100) * 1.1) - 24}px;width:60px;height:60px;background:#FFFFFF;border-right:6px solid ${NAVY};border-bottom:6px solid ${NAVY};transform:rotate(45deg);"></div>
  <div style="display:flex;align-items:center;position:absolute;left:72px;bottom:56px;">
    <img src="${smallRecordUri}" width="120" height="120" />
    <div style="display:flex;flex-direction:column;margin-left:28px;">
      ${row(`font-size:${fit(v.t, 560, 56)}px;line-height:1.2;`, v.t)}
      ${row(`font-size:30px;color:${GRAY};`, `${v.a}<span style="font-family:Quicksand;margin-left:16px;">${v.s}–${v.e}</span>`)}
    </div>
  </div>
  ${tag()}
</div>`,
};

const timeCard: Template = {
	fonts: [ZEN, ZEN_BLACK, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:#FFFFFF;position:relative;color:${NAVY};font-family:Zen;">
  <div style="display:flex;position:absolute;left:72px;top:30px;font-family:Quicksand;font-size:260px;line-height:1;color:#FFFFFF;-webkit-text-stroke:8px ${NAVY};">${v.s}</div>
  <div style="display:flex;position:absolute;right:72px;top:76px;background:${YELLOW};border-radius:999px;padding:8px 30px;font-family:ZenBlack;font-size:${fit(v.k, 360, 48)}px;">${v.k}</div>
  <div style="display:flex;position:absolute;left:72px;top:356px;width:1056px;height:18px;border-radius:9px;background:#E1E7EE;"></div>
  <div style="display:flex;position:absolute;left:${72 + Math.round(v.p0 * 1056)}px;top:348px;width:${Math.max(28, Math.round((v.p1 - v.p0) * 1056))}px;height:34px;border-radius:8px;background:${YELLOW};border:4px solid ${NAVY};"></div>
  <div style="display:flex;flex-direction:column;position:absolute;left:72px;bottom:52px;">
    ${row(`font-size:${fit(v.t, 640, 60)}px;line-height:1.2;`, v.t)}
    ${row(`font-size:32px;color:${GRAY};`, v.a)}
  </div>
  ${tag()}
</div>`,
};

const MINCHO: Font = { name: "Mincho", family: "Shippori+Mincho+B1", weight: 800 };
const MINCHO_BODY: Font = { name: "MinchoBody", family: "Shippori+Mincho+B1", weight: 500 };
const BRUSH: Font = { name: "Brush", family: "Yuji+Syuku", weight: 400 };
const REGGAE: Font = { name: "Reggae", family: "Reggae+One", weight: 400 };
const DELA: Font = { name: "Dela", family: "Dela+Gothic+One", weight: 400 };
const BEBAS: Font = { name: "Bebas", family: "Bebas+Neue", weight: 400 };
const TRAIN: Font = { name: "Train", family: "Train+One", weight: 400 };
const DOT: Font = { name: "Dot", family: "DotGothic16", weight: 400 };

const lined = (label: string, inner: string) =>
	`<div style="display:flex;align-items:baseline;border-bottom:2px solid ${NAVY};padding-bottom:6px;margin-top:12px;font-family:MinchoBody;font-size:30px;"><div style="display:flex;width:150px;">${label}</div>${inner}</div>`;

const chartCard: Template = {
	fonts: [ZEN, MINCHO, MINCHO_BODY, BRUSH, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;box-sizing:border-box;padding:30px;background:${SKY};position:relative;color:${NAVY};">
  <div style="display:flex;flex-direction:column;width:1140px;height:570px;box-sizing:border-box;background:#FFFFFF;border-radius:20px;border-top:18px solid ${NAVY};padding:24px 56px;">
    <div style="display:flex;justify-content:center;font-family:Mincho;font-size:56px;letter-spacing:40px;">診断書</div>
    ${lined("症　状", `<div style="display:flex;flex-direction:column;font-family:Mincho;font-size:${fit(`${v.s}の${v.kn}が`, 820, 56)}px;line-height:1.15;"><div style="display:flex;">${v.s}の${v.kn}が</div><div style="display:flex;">頭から離れない</div></div>`)}
    ${lined("所　見", `<div style="display:flex;flex:1;font-size:${fit(`${v.a}「${v.t}」の ${v.s}–${v.e} を聴くと鳥肌が立つ`, 860, 30, 20)}px;">${v.a}「${v.t}」の ${v.s}–${v.e} を聴くと鳥肌が立つ</div>`)}
    ${lined("処　方", `<div style="display:flex;">この区間を、気が済むまでくり返し聴くこと</div>`)}
  </div>
  <div style="display:flex;align-items:center;position:absolute;left:86px;bottom:56px;font-family:MinchoBody;font-size:24px;">
    ${v.date}　cool 医院
    <div style="display:flex;align-items:center;justify-content:center;width:84px;height:84px;margin-left:24px;border:5px solid ${SKY};border-radius:42px;color:#3A9BD0;font-family:Brush;font-size:30px;transform:rotate(-12deg);">cool</div>
  </div>
  ${tag()}
</div>`,
};

const previewCard: Template = {
	fonts: [ZEN, REGGAE, DELA, QUICK],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:${YELLOW};position:relative;color:${NAVY};">
  <div style="display:flex;position:absolute;left:-40px;top:210px;width:1300px;height:230px;background:${NAVY};transform:rotate(-6deg);"></div>
  <div style="display:flex;position:absolute;left:60px;top:40px;font-family:Reggae;font-size:70px;transform:rotate(-6deg);">次回</div>
  <div style="display:flex;position:absolute;left:60px;top:240px;font-family:Reggae;font-size:${fit(`「${v.s}、${v.kn}覚醒」`, 1040, 130)}px;line-height:1.1;color:${YELLOW};transform:rotate(-6deg);">「${v.s}、${v.kn}覚醒」</div>
  <div style="display:flex;position:absolute;right:60px;top:396px;font-family:Dela;font-size:64px;transform:rotate(-6deg);">お楽しみに！</div>
  <div style="display:flex;position:absolute;left:60px;bottom:40px;font-family:Zen;font-size:30px;">${v.a}「${v.t}」</div>
  ${tag()}
</div>`,
};

const flyerCard: Template = {
	fonts: [ZEN, BEBAS, TRAIN],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;background:${NAVY};position:relative;color:#1C2129;">
  <div style="display:flex;flex-direction:column;justify-content:space-between;position:absolute;left:90px;top:26px;width:1020px;height:578px;box-sizing:border-box;transform:rotate(-1.5deg);background:#E8F4FB;padding:28px 48px;">
    <div style="display:flex;justify-content:space-between;font-family:Bebas;font-size:52px;letter-spacing:4px;"><div style="display:flex;">ONE NIGHT ONLY</div><div style="display:flex;">TICKET ¥0</div></div>
    ${row(`font-family:Train;font-size:${fit(v.k, 900, 200)}px;line-height:1;`, v.k)}
    <div style="display:flex;font-family:Bebas;font-size:84px;line-height:1;"><div style="display:flex;margin-right:48px;">OPEN ${v.s}</div><div style="display:flex;">CLOSE ${v.e}</div></div>
    <div style="display:flex;flex-direction:column;font-family:Zen;">
      ${row(`font-size:${fit(`出演　${v.a}`, 640, 38)}px;`, `出演　${v.a}`)}
      ${row(`font-size:${fit(`演目「${v.t}」`, 640, 28)}px;`, `演目「${v.t}」`)}
    </div>
  </div>
  <div style="display:flex;position:absolute;left:50px;top:8px;width:190px;height:50px;background:rgba(255,216,77,0.85);transform:rotate(-26deg);"></div>
  <div style="display:flex;position:absolute;right:40px;top:8px;width:210px;height:50px;background:rgba(255,216,77,0.85);transform:rotate(24deg);"></div>
  ${tag()}
</div>`,
};

const dartsCard: Template = {
	fonts: [ZEN, BEBAS, DOT],
	html: (v) => `
<div style="display:flex;flex-direction:column;justify-content:space-between;width:1200px;height:630px;box-sizing:border-box;padding:36px 56px;background:${NAVY};position:relative;color:${YELLOW};font-family:Dot;">
  <div style="display:flex;justify-content:space-between;align-items:baseline;">
    ${row("font-family:Bebas;font-size:96px;letter-spacing:6px;", "BULL'S EYE!!")}
    ${row(`font-family:Zen;font-size:26px;color:${SKY};`, `${v.a}「${v.t}」`)}
  </div>
  <div style="display:flex;flex-direction:column;font-size:124px;line-height:1.05;color:#FFFFFF;">
    ${row("", `${v.s}に`)}
    ${row("", "射抜かれました")}
  </div>
  <div style="display:flex;font-size:30px;margin-bottom:6px;">
    ${row(`border:3px solid ${YELLOW};padding:8px 20px;margin-right:22px;`, `THROW ${v.kn}`)}
    ${row(`border:3px solid ${SKY};color:${SKY};padding:8px 20px;`, `HIT ${v.s}-${v.e}`)}
  </div>
  ${tag()}
</div>`,
};

const thanksCard: Template = {
	fonts: [ZEN, BRUSH],
	html: (v) => `
<div style="display:flex;width:1200px;height:630px;box-sizing:border-box;padding:26px;background:#FFFFFF;position:relative;color:${NAVY};font-family:Brush;">
  <div style="display:flex;width:1148px;height:578px;box-sizing:border-box;border:6px solid ${SKY};padding:8px;">
    <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;width:100%;height:100%;box-sizing:border-box;border:4px solid ${NAVY};padding:20px 64px;">
      ${row("font-size:90px;letter-spacing:30px;line-height:1;", "感謝状")}
      ${row("align-self:flex-start;font-size:52px;", `${v.kn}　様`)}
      <div style="display:flex;flex-direction:column;align-items:center;font-size:30px;line-height:1.6;">
        ${row("", `あなたの「${v.t}」${v.s} から ${v.e} のおかげで`)}
        ${row("", "今日もなんとか がんばれました")}
        ${row("", "ここに 感謝の気持ちを表します")}
      </div>
      <div style="display:flex;align-self:flex-start;align-items:center;font-size:30px;">
        ${v.date}　聴いた人より
        <div style="display:flex;align-items:center;justify-content:center;width:90px;height:90px;margin-left:20px;background:${YELLOW};border:4px solid ${NAVY};font-size:30px;transform:rotate(4deg);">之印</div>
      </div>
    </div>
  </div>
  ${tag()}
</div>`,
};

// 切り抜きの番号で決める。同じ切り抜きはいつ送っても同じ柄になる
export const TEMPLATES: Template[] = [recordCard, chartCard, chatCard, previewCard, meterCard, flyerCard, bubbleCard, dartsCard, timeCard, thanksCard];

export const pickTemplate = (id: number) => TEMPLATES[((id % TEMPLATES.length) + TEMPLATES.length) % TEMPLATES.length];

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
	const text = html
		.replace(/<[^>]*>/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/[ \t\r\n]+/g, "");
	return Array.from(new Set(Array.from(`${text}0123456789:–-`))).join("");
};

const render = async (t: Template, html: string) => {
	const text = glyphs(html);
	const datas = await Promise.all(t.fonts.map((f) => loadFont(f, text)));
	return new ImageResponse(html, {
		width: 1200,
		height: 630,
		fonts: t.fonts.map((f, i) => ({ name: f.name, data: datas[i], weight: 400 as const, style: "normal" as const })),
	});
};

export const momentCard = (d: CardData) => {
	const t = pickTemplate(d.id);
	return render(t, t.html(view(d)));
};

// 曲のページのカード。ジャケットの代わりにレコードを出す
export const songCard = (o: { title: string; artist: string; count: number }) => {
	const t = esc(cut(o.title, 20));
	const a = esc(cut(o.artist, 24));
	const html = `
<div style="display:flex;width:1200px;height:630px;background:${SKY};position:relative;color:${NAVY};font-family:Zen;">
  <img src="${recordUri(null, YELLOW, SKY)}" width="780" height="780" style="position:absolute;left:700px;top:-75px;" />
  <div style="display:flex;flex-direction:column;justify-content:center;position:absolute;left:72px;top:60px;width:600px;height:400px;">
    ${row(`font-size:${fit(o.title, 580, 88)}px;line-height:1.15;`, t)}
    ${row("font-size:36px;margin-top:16px;", a)}
    ${row("font-size:30px;margin-top:28px;", `<span style="font-family:Quicksand;margin-right:8px;">${o.count}</span>件の切り抜き`)}
  </div>
  ${tag()}
</div>`;
	return render({ fonts: [ZEN, QUICK], html: () => html }, html);
};
