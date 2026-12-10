import opentype from "opentype.js";
import fs from "node:fs";

const font = opentype.loadSync("fonts/Quicksand.ttf");
const S = 100;
const INK = "#2A323D";

const glyph = (ch, x) => {
	const p = font.getPath(ch, x, 0, S);
	return { d: p.toPathData(2), box: p.getBoundingBox(), adv: font.getAdvanceWidth(ch, S) };
};

const disc = (cx, cy, r, arc, ink) => {
	const k = r / 50;
	const t = (v) => (v * k).toFixed(2);
	return `<g transform="translate(${(cx - r).toFixed(2)} ${(cy - r).toFixed(2)})">
  <circle cx="${t(50)}" cy="${t(50)}" r="${t(44)}" fill="none" stroke="${arc ? (ink === INK ? "#E0EFF8" : "#64AFDD") : ink}" stroke-width="${t(12)}"/>
  ${arc ? `<path d="M${t(50)} ${t(6)}a${t(44)} ${t(44)} 0 0 1 ${t(40)} ${t(26)}" fill="none" stroke="#FFD84D" stroke-width="${t(14)}" stroke-linecap="round"/>` : ""}
  <circle cx="${t(50)}" cy="${t(50)}" r="${t(28)}" fill="${ink}"/>
  <path d="M${t(50)} ${t(28)}a${t(22)} ${t(22)} 0 0 1 ${t(19)} ${t(11)}" fill="none" stroke="${ink === INK ? "#FFFFFF" : INK}" stroke-opacity="0.45" stroke-width="${t(5)}" stroke-linecap="round"/>
  <circle cx="${t(50)}" cy="${t(50)}" r="${t(6)}" fill="${ink === INK ? "#F7F8F9" : INK}"/>
</g>`;
};

export const logo = ({ wave = "#64AFDD", ink = INK } = {}) => {
	const c = glyph("c", 0);
	const cb = c.box;
	const xh = cb.y2 - cb.y1;
	const D = xh * 1.28;
	const gap = 5;
	const cy = (cb.y1 + cb.y2) / 2;
	let x = c.adv + gap;
	const d1 = x + D / 2;
	x += D + gap;
	const d2 = x + D / 2;
	x += D + gap;
	const l = glyph("l", x);
	const right = l.box.x2;
	const top = Math.min(l.box.y1, cy - D / 2);
	const bottom = Math.max(cb.y2, cy + D / 2);
	const width = right - cb.x1;
	const waveW = width * 0.86;
	const waveH = waveW * (12 / 54);
	const waveX = cb.x1 + (width - waveW) / 2;
	const waveY = top - waveH - 14;
	const pad = 4;
	const vb = [cb.x1 - pad, waveY - pad, width + pad * 2, bottom - waveY + pad * 2];
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map((v) => v.toFixed(2)).join(" ")}">
<title>cool</title>
<g transform="translate(${waveX.toFixed(2)} ${waveY.toFixed(2)}) scale(${(waveW / 54).toFixed(4)})"><path d="M2 8c5-6 9-6 14 0s9 6 14 0 9-6 14 0 7 4 8 2" fill="none" stroke="${wave}" stroke-width="2.3" stroke-linecap="round"/></g>
<path d="${c.d}" fill="${ink}"/>
${disc(d1, cy, D / 2, false, ink)}
${disc(d2, cy, D / 2, true, ink)}
<path d="${l.d}" fill="${ink}"/>
</svg>
`;
	return { svg, w: vb[2], h: vb[3] };
};

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/cool-logo.svg`, logo().svg);
fs.writeFileSync(`${out}/cool-logo-on-dark.svg`, logo({ wave: "#BFE3F6", ink: "#FFFFFF" }).svg);
if (process.argv[3]) fs.copyFileSync(process.argv[3], `${out}/cool-mark.svg`);
console.log("ok", logo().w.toFixed(1), logo().h.toFixed(1));
