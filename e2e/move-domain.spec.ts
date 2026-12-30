import { expect, test } from "@playwright/test";
import { mergeSaved } from "../src/react-app/move";
import { movedUrl, safeUrl } from "../src/worker/move";

test("old pages move to the same path on the new domain", { tag: "@once" }, () => {
	expect(movedUrl("https://cool.y4bu.net/")).toBe("https://morceau.y4bu.net/#from-cool");
	expect(movedUrl("https://cool.y4bu.net/c/2?card=wave")).toBe("https://morceau.y4bu.net/c/2?card=wave#from-cool");
});

test("other domains do not move", { tag: "@once" }, () => {
	expect(movedUrl("https://morceau.y4bu.net/c/2")).toBeNull();
	expect(movedUrl("https://cool.y4bu.net.example.com/")).toBeNull();
	expect(movedUrl("http://localhost:5181/")).toBeNull();
});

test("a first visit takes everything saved on the old domain", { tag: "@once" }, () => {
	const old = { "cool:device": "old-device", "cool:tokens": '{"1":"a"}', "cool:rx": '["1:fire"]', "cool:volume": "40" };
	expect(mergeSaved({}, old)).toEqual(old);
});

test("values already saved on the new domain are kept", { tag: "@once" }, () => {
	const now = { "cool:device": "new-device", "cool:tokens": '{"2":"b"}', "cool:rx": '["2:fire"]', "cool:volume": "80" };
	const old = { "cool:device": "old-device", "cool:tokens": '{"1":"a"}', "cool:rx": '["1:fire"]', "cool:volume": "40" };
	expect(mergeSaved(now, old)).toEqual({ "cool:device": "old-device", "cool:tokens": '{"1":"a","2":"b"}', "cool:rx": '["2:fire","1:fire"]' });
});

test("broken or unrelated values do not get in", { tag: "@once" }, () => {
	expect(mergeSaved({ "cool:rx": '["2:fire"]' }, { "cool:rx": "{broken", other: "x", "cool:moved": "1" })).toEqual({});
});

test("the hand-over only returns to pages of the new domain", { tag: "@once" }, () => {
	const top = "https://morceau.y4bu.net/";
	expect(safeUrl("/c/2?card=wave")).toBe(`${top}c/2?card=wave`);
	for (const to of ["https://example.com/", "//example.com/", "/\\example.com", "javascript:alert(1)", null]) expect(safeUrl(to)).toBe(top);
	for (const to of ["/.//example.com", "https://morceau.y4bu.net//example.com"]) expect(new URL(safeUrl(to), top).origin).toBe(new URL(top).origin);
});

test("the hand-over page is closed outside the old domain", { tag: "@once" }, async ({ request }) => {
	expect((await request.get("/app/move")).status()).toBe(404);
	expect((await request.post("/app/move")).status()).toBe(404);
});

test("pages now served through the worker still open", { tag: "@once" }, async ({ request }) => {
	for (const path of ["/", "/post", "/me", "/settings/play", "/contact", "/ranking/week"]) {
		const res = await request.get(path, { headers: { Accept: "text/html" } });
		expect(res.status(), path).toBe(200);
		expect(await res.text(), path).toContain('id="root"');
	}
});
