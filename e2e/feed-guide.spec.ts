import { expect, test } from "./fixtures";

// 初めての端末にする（最初の1回だけ、見たことの印を消す）
const firstVisit = async (page: import("@playwright/test").Page) =>
	page.addInitScript(() => {
		if (sessionStorage.getItem("cleared")) return;
		localStorage.removeItem("cool:feed-guide-seen");
		localStorage.removeItem("cool:welcome-seen");
		sessionStorage.setItem("cleared", "1");
	});

test("初めてフィードを開くと、使い方ガイドを4枚で出す。最後は「はじめる」で閉じ、次からは出さない", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	const guide = page.getByRole("dialog");
	await expect(guide).toBeVisible();
	// フィードでは「初めて来たときの案内」を出さず、見かただけを出す
	await expect(page.getByRole("dialog", { name: "cool へようこそ" })).toHaveCount(0);
	await expect(guide.getByRole("heading", { name: /次の曲/ })).toBeVisible();
	for (const title of ["友だちに送れる", "いいと思ったら押す", "自分でも切り抜ける"]) {
		await guide.getByRole("button", { name: "次へ" }).click();
		await expect(guide.getByRole("heading", { name: title })).toBeVisible();
	}
	await expect(guide.getByRole("button", { name: "とばす" })).toHaveCount(0);
	await guide.getByRole("button", { name: "はじめる" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await page.reload();
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	// 見かたを見たら、ほかのページで案内も出さない（2つを続けて出さない）
	await page.goto("/songs");
	await expect(page.getByRole("heading", { name: "曲を探す" })).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("見かたは「とばす」で閉じられる", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	await page.getByRole("dialog").getByRole("button", { name: "とばす" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("「戻る」で前の1枚に戻れる。最初の1枚には出さない。左右のキーでも動く", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	const guide = page.getByRole("dialog");
	await expect(guide.getByRole("button", { name: "戻る" })).toHaveCount(0);
	await guide.getByRole("button", { name: "次へ" }).click();
	await expect(guide.getByRole("heading", { name: "友だちに送れる" })).toBeVisible();
	await guide.getByRole("button", { name: "戻る" }).click();
	await expect(guide.getByRole("heading", { name: /次の曲/ })).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(guide.getByRole("heading", { name: "友だちに送れる" })).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(guide.getByRole("heading", { name: /次の曲/ })).toBeVisible();
});

test("フィードの「？」から、いつでも使い方ガイドを開ける", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('.slide[data-index="0"]')).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.getByRole("button", { name: "使い方" }).click();
	await expect(page.getByRole("dialog").getByRole("heading", { name: /次の曲/ })).toBeVisible();
});

test("背の低い画面でも、使い方ガイドのボタンと文字が画面に収まる", async ({ page }, info) => {
	await firstVisit(page);
	const width = info.project.name === "phone" ? 320 : 1024;
	await page.setViewportSize({ width, height: 568 });
	await page.goto("/");
	const guide = page.getByRole("dialog");
	for (let i = 0; i < 4; i++) {
		const next = guide.getByRole("button", { name: i < 3 ? "次へ" : "はじめる" });
		const button = (await next.boundingBox())!;
		// 浮かび上がる動きが終わった位置で見る
		await guide.locator(".guide-step").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
		const words = (await guide.locator(".guide-words").boundingBox())!;
		const dots = (await guide.locator(".guide-dots").boundingBox())!;
		expect(button.y + button.height).toBeLessThanOrEqual(568);
		expect(words.y + words.height).toBeLessThanOrEqual(dots.y + 1);
		if (i < 3) await next.click();
	}
});

test("使い方ガイドを閉じると、動画が今の1枚の枠に重なって出る", async ({ page }) => {
	await firstVisit(page);
	await page.goto("/");
	const guide = page.getByRole("dialog");
	await expect(guide).toBeVisible();
	// 並びが届いたあとに閉じる（届く前に閉じると、並びが届いたときに位置が合ってしまう）
	const frame = page.locator('.slide[data-index="0"] .slide-video');
	await expect(frame).toBeVisible();
	await expect(page.locator(".feed-stage")).toHaveCount(0);
	await guide.getByRole("button", { name: "とばす" }).click();
	const stage = page.locator(".feed-stage");
	await expect(stage).toBeVisible();
	await expect
		.poll(async () => {
			const [a, b] = [await stage.boundingBox(), await frame.boundingBox()];
			return !!a && !!b && Math.abs(a.y - b.y) <= 2 && Math.abs(a.width - b.width) <= 2 && Math.abs(a.height - b.height) <= 2;
		})
		.toBe(true);
});
