import { createRequire } from "node:module";
const require = createRequire("/Users/nasuhayato/Developer/projects/cool/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const jobs = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
for (const j of jobs) {
	const page = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: j.scale ?? 1 });
	await page.setContent(j.html, { waitUntil: "networkidle" });
	await page.evaluate(() => document.fonts.ready);
	fs.mkdirSync(path.dirname(j.out), { recursive: true });
	await page.screenshot({ path: j.out, omitBackground: !!j.transparent });
	await page.close();
	console.log(j.out);
}
await browser.close();
