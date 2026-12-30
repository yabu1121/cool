// morceau のロゴを書き出す。node brand/make-logo.mjs [出力先（省くと brand）]
// 字は書体を使わず、線で描いている。「o」から黄色いひとかけらが離れ、「c」は開いた輪の中に盤が入る
import fs from "node:fs";

const INK = "#2A323D";
const WHITE = "#FFFFFF";
const PAPER = "#F7F8F9";
const SKY = "#7CC6EE";
const SKY_DEEP = "#64AFDD";
const YELLOW = "#FFD84D";

// ring は「c」の輪、label は盤のまん中の色
const COLORS = {
	light: { ink: INK, ring: SKY, disc: INK, label: SKY_DEEP },
	small: { ink: INK, ring: "#4FA6DB", disc: INK, label: SKY_DEEP },
	// 空色の背景に
	sky: { ink: INK, ring: WHITE, disc: INK, label: SKY },
	dark: { ink: PAPER, ring: SKY, disc: PAPER, label: SKY_DEEP },
};

// 字の線と、字の幅
const GLYPHS = {
	m: { d: "M0 0V-36a17 18 0 0 1 34 0V0M34 -36a17 18 0 0 1 34 0V0", w: 68 },
	o: { w: 60 },
	r: { d: "M0 0V-28C0 -44 10 -54 26 -54", w: 22 },
	c: { w: 49 },
	e: { d: "M2 -28H54A27 27 0 1 0 46 -7", w: 54 },
	a: { d: "M54 -27a27 27 0 1 0 -54 0a27 27 0 1 0 54 0V0", w: 54 },
	u: { d: "M0 -54V-24a24 24 0 0 0 48 0V-54", w: 48 },
};

// 半径27の円の上の点
const at = (deg) => {
	const t = (deg * Math.PI) / 180;
	return `${(27 + 27 * Math.cos(t)).toFixed(2)} ${(-27 + 27 * Math.sin(t)).toFixed(2)}`;
};

const line = (d, width, color, extra = "") =>
	`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

// small は小さく出すとき用。線を太くする
export const logo = (color, small = false) => {
	const width = small ? 10 : 8.5;
	const gap = small ? 14 : 15;
	const special = {
		o:
			line(`M${at(-1)}A27 27 0 1 1 ${at(-89)}`, width, color.ink) +
			line(`M${at(-76)}A27 27 0 0 1 ${at(-14)}`, small ? 17.5 : 16.5, YELLOW, ' transform="translate(12.5 -12.5)"'),
		c:
			line(`M${at(-44)}A27 27 0 1 0 ${at(44)}`, width, color.ring) +
			`<circle cx="27" cy="-27" r="15.5" fill="${color.disc}"/><circle cx="27" cy="-27" r="5.6" fill="${color.label}"/>` +
			(small ? "" : `<circle cx="27" cy="-27" r="1.9" fill="${WHITE}"/>`),
	};
	let x = 0;
	let body = "";
	for (const ch of "morceau") {
		const g = GLYPHS[ch];
		body += `<g transform="translate(${x} 0)">${special[ch] ?? line(g.d, width, color.ink)}</g>\n`;
		x += g.w + width + gap;
	}
	const right = x - gap - width;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -82 ${right + 12} 88">\n<title>morceau</title>\n${body}</svg>\n`;
};

const out = process.argv[2] ?? "brand";
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/morceau-logo.svg`, logo(COLORS.light));
fs.writeFileSync(`${out}/morceau-logo-small.svg`, logo(COLORS.small, true));
fs.writeFileSync(`${out}/morceau-logo-on-sky.svg`, logo(COLORS.sky));
fs.writeFileSync(`${out}/morceau-logo-small-on-sky.svg`, logo(COLORS.sky, true));
fs.writeFileSync(`${out}/morceau-logo-on-dark.svg`, logo(COLORS.dark));
