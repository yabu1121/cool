import { expect, test } from "./fixtures";

// HTML だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "HTML なので1回だけ"));

const pick = (html: string, pattern: RegExp) => html.match(pattern)?.[1];
const canonical = (html: string) => new URL(pick(html, /rel="canonical" href="([^"]*)"/) ?? "").pathname;

test("each fixed page has its own title, description and canonical URL", async ({ request }) => {
	const paths = ["/", "/songs", "/ranking", "/terms", "/privacy"];
	const titles = new Set<string | undefined>();
	const descriptions = new Set<string | undefined>();
	for (const path of paths) {
		const res = await request.get(path);
		expect(res.status(), path).toBe(200);
		const html = await res.text();
		expect(canonical(html), path).toBe(path);
		expect(html, path).not.toContain("noindex");
		titles.add(pick(html, /<title>([^<]*)<\/title>/));
		descriptions.add(pick(html, /name="description" content="([^"]*)"/));
	}
	expect(titles.size).toBe(paths.length);
	expect(descriptions.size).toBe(paths.length);
});

test("a song without clips opens but stays out of search", async ({ request }) => {
	const res = await request.get("/songs/999999999999");
	expect(res.status()).toBe(200);
	const html = await res.text();
	expect(html).toContain('<meta name="robots" content="noindex" />');
	expect(canonical(html)).toBe("/songs/999999999999");
});

test("a song with clips can be found by search", async ({ request }) => {
	const { moments } = (await (await request.get("/api/moments")).json()) as { moments: { songId: string }[] };
	const html = await (await request.get(`/songs/${moments[0].songId}`)).text();
	expect(html).not.toContain("noindex");
});
