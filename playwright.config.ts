import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "e2e",
	timeout: 60_000,
	workers: 1,
	reporter: [["list"]],
	outputDir: "e2e/.results",
	use: {
		baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5181",
		channel: "chrome",
		headless: true,
		locale: "ja-JP",
		timezoneId: "Asia/Tokyo",
		launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
	},
	projects: [
		{ name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
		// @once は、画面の幅で変わらないテスト。スマホの方だけで流す
		{ name: "desktop", grepInvert: /@once/, use: { viewport: { width: 1440, height: 900 } } },
	],
	webServer: {
		command: "sh e2e/server.sh",
		url: "http://localhost:5181/api/auth-config",
		reuseExistingServer: true,
		timeout: 60_000,
	},
});
