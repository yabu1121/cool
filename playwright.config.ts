import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "e2e",
	timeout: 60_000,
	workers: 1,
	reporter: [["list"]],
	outputDir: "e2e/.results",
	use: {
		baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5179",
		channel: "chrome",
		headless: true,
		locale: "ja-JP",
		timezoneId: "Asia/Tokyo",
		launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
	},
	projects: [
		{ name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
		{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
	],
	webServer: {
		command: "npx vite --port 5179 --strictPort",
		url: "http://localhost:5179/api/auth-config",
		reuseExistingServer: true,
		timeout: 60_000,
	},
});
