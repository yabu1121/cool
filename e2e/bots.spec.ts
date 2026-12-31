import { expect, test } from "@playwright/test";
import { isBot } from "../src/worker/bots";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const KDDI = 2516;

test("treats browsers and the iPhone app on home or mobile networks as people", { tag: "@once" }, () => {
	for (const ua of [
		IPHONE,
		CHROME,
		`${IPHONE} Line/15.0.0`,
		"Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
		"Cool/16 CFNetwork/3826.500.131 Darwin/24.5.0",
	]) {
		expect(isBot(ua, KDDI), ua).toBe(false);
	}
	expect(isBot(CHROME, undefined)).toBe(false);
});

test("treats iCloud Private Relay exits as people", { tag: "@once" }, () => {
	for (const asn of [13335, 36183, 54113]) expect(isBot(IPHONE, asn), String(asn)).toBe(false);
});

test("treats crawlers, empty names and cloud servers as bots", { tag: "@once" }, () => {
	for (const ua of [
		"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
		"Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36",
		"",
		undefined,
	]) {
		expect(isBot(ua, KDDI), ua).toBe(true);
	}
	expect(isBot(CHROME, 16509)).toBe(true);
});
