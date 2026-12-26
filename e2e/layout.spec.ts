import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const IGNORED = [/youtube/i, /ytimg/i, /doubleclick/i, /googlevideo/i, /Failed to load resource.*(404|429)/i, /ERR_BLOCKED_BY_CLIENT/];

const watchErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
	page.on("console", (m) => {
		if (m.type() !== "error") return;
		const text = `${m.text()} ${m.location().url}`;
		if (!IGNORED.some((r) => r.test(text))) errors.push(`console: ${m.text()}`);
	});
	return errors;
};

const layoutProblems = (page: Page) =>
	page.evaluate(() => {
		const problems: string[] = [];
		const vw = document.documentElement.clientWidth;
		if (document.documentElement.scrollWidth > vw + 1) problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${vw}`);
		const clipped = (el: Element) => {
			for (let p = el.parentElement; p; p = p.parentElement) {
				const s = getComputedStyle(p);
				if (/(hidden|auto|scroll|clip)/.test(s.overflowX)) return true;
			}
			return false;
		};
		for (const el of document.querySelectorAll("button, a, h1, h2, p, .title, .chip, input, select")) {
			const r = el.getBoundingClientRect();
			const s = getComputedStyle(el);
			if (r.width === 0 || r.height === 0 || s.visibility === "hidden" || s.opacity === "0") continue;
			if ((r.right > vw + 1 || r.left < -1) && !clipped(el))
				problems.push(`off screen: <${el.tagName.toLowerCase()}> "${(el.textContent ?? "").trim().slice(0, 30)}"`);
			if (
				el.scrollWidth > el.clientWidth + 2 &&
				s.overflow === "visible" &&
				s.textOverflow !== "ellipsis" &&
				!["INPUT", "SELECT"].includes(el.tagName) &&
				s.whiteSpace === "nowrap"
			)
				problems.push(`text overflows: "${(el.textContent ?? "").trim().slice(0, 30)}"`);
		}
		const pinned = (el: Element) => {
			for (let p: Element | null = el; p; p = p.parentElement) {
				const pos = getComputedStyle(p).position;
				if (pos === "fixed" || pos === "sticky") return true;
			}
			return false;
		};
		const controls = [...document.querySelectorAll("button, a")].filter((el) => {
			if (pinned(el)) return false;
			const r = el.getBoundingClientRect();
			const s = getComputedStyle(el);
			return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.opacity !== "0" && r.bottom > 0 && r.top < innerHeight;
		});
		for (let i = 0; i < controls.length; i++) {
			for (let j = i + 1; j < controls.length; j++) {
				const a = controls[i];
				const b = controls[j];
				if (a.contains(b) || b.contains(a)) continue;
				const x = a.getBoundingClientRect();
				const y = b.getBoundingClientRect();
				const w = Math.min(x.right, y.right) - Math.max(x.left, y.left);
				const h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
				if (w > 6 && h > 6) {
					const top = document.elementFromPoint(Math.max(x.left, y.left) + w / 2, Math.max(x.top, y.top) + h / 2);
					if (top && (a.contains(top) || b.contains(top)))
						problems.push(
							`controls overlap: "${(a.textContent || a.getAttribute("aria-label") || "").trim().slice(0, 20)}" / "${(b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 20)}"`,
						);
				}
			}
		}
		return [...new Set(problems)];
	});

const hiddenUnderNav = (page: Page) =>
	page.evaluate(async () => {
		const nav = document.querySelector(".bottomnav");
		if (!nav || getComputedStyle(nav).display === "none") return [];
		const scroller =
			[...document.querySelectorAll("*")].find((el) => {
				const s = getComputedStyle(el);
				return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4;
			}) ?? document.scrollingElement!;
		scroller.scrollTop = scroller.scrollHeight;
		window.scrollTo(0, document.documentElement.scrollHeight);
		await new Promise((r) => setTimeout(r, 400));
		const top = nav.getBoundingClientRect().top;
		const all = [...document.querySelectorAll("main button, main a, main input")].filter((el) => {
			const r = el.getBoundingClientRect();
			return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
		});
		const last = all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
		if (!last) return [];
		const r = last.getBoundingClientRect();
		return r.bottom > top + 2 && r.top < innerHeight ? [`last control under the nav: "${(last.textContent ?? "").trim().slice(0, 20)}"`] : [];
	});

const firstMoment = async (page: Page) => {
	const res = await page.request.get("/api/moments");
	const { moments } = (await res.json()) as { moments: { id: number; songId: string }[] };
	return moments[0];
};

const pages: [string, (page: Page) => Promise<string>][] = [
	["フィード", async () => "/"],
	["切り抜く", async () => "/post"],
	["曲を探す", async () => "/songs"],
	["ランキング", async () => "/ranking"],
	["ランキング（曲）", async () => "/ranking?type=songs&period=all"],
	["コレクション", async () => "/me"],
	["その他", async () => "/settings"],
	["アカウントの削除", async () => "/settings/delete"],
	["利用規約", async () => "/terms"],
	["プライバシー", async () => "/privacy"],
	["見つからない", async () => "/nothing-here"],
	["曲のページ", async (page) => `/songs/${(await firstMoment(page)).songId}`],
	["切り抜く画面", async (page) => `/songs/${(await firstMoment(page)).songId}/cut`],
	["届いた切り抜き", async (page) => `/c/${(await firstMoment(page)).id}`],
];

for (const [name, path] of pages) {
	test(`崩れがない：${name}`, async ({ page }, info) => {
		const errors = watchErrors(page);
		await page.goto(await path(page));
		await page.waitForLoadState("networkidle").catch(() => undefined);
		await page.waitForTimeout(1500);
		await expect(page.getByText("読み込み中…")).toHaveCount(0);
		await page.screenshot({ path: `e2e/.shots/${info.project.name}-${name}.png`, fullPage: true });
		expect(await layoutProblems(page)).toEqual([]);
		if (!page.url().endsWith("/")) expect(await hiddenUnderNav(page)).toEqual([]);
		expect(errors).toEqual([]);
	});
}
