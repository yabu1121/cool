import { expect, test } from "./fixtures";

type FakePlayer = { t: number };

const SONG = "1648876333";

test("own clips can be sent back without cutting a new one", async ({ page }) => {
	const own = {
		id: 9301,
		songId: SONG,
		seconds: 64,
		endSeconds: 79,
		youtubeId: "-VKIqrvVOpo",
		kind: "vocal",
		body: "",
		likes: 0,
		authorKey: null,
		createdAt: new Date().toISOString(),
		reactions: {},
		song: {
			id: SONG,
			title: "自分の曲",
			artistId: "a",
			artistName: "テスト",
			albumName: null,
			artworkUrl: null,
			storeUrl: null,
			durationMs: 200_000,
			youtubeId: "-VKIqrvVOpo",
		},
	};
	await page.route(/\/api\/me(\?|$)/, (r) => r.fulfill({ json: { user: null, deletion: null, reacted: [], mine: [own] } }));
	await page.goto("/post?reply=1");
	await expect(page.getByRole("heading", { name: "お返しに1曲送る" })).toBeVisible();
	// 検索欄は、いつもの切り抜く画面と同じくいちばん上に置く
	const ownList = page.getByRole("region", { name: "自分の切り抜きから送る" });
	const search = page.getByPlaceholder("曲名か YouTube のリンク");
	// 出てくる動きが終わるまで待って比べる
	await expect.poll(async () => (await ownList.boundingBox())!.y - (await search.boundingBox())!.y).toBeGreaterThan(0);
	await ownList.getByRole("button", { name: "自分の曲" }).click();
	const sheet = page.getByRole("dialog", { name: "友だちに送る" });
	await expect(sheet.getByText("ここ聴いて！「自分の曲」1:04")).toBeVisible();
	await expect(sheet.getByRole("link", { name: "LINE で送る" })).toHaveAttribute("href", /9301/);
	// ふつうに切り抜きに来たときは出さない
	await page.goto("/post");
	await expect(page.getByRole("heading", { name: "切り抜く", exact: true })).toBeVisible();
	await expect(page.getByRole("region", { name: "自分の切り抜きから送る" })).toHaveCount(0);
});

test("a clip cut as a reply leads to LINE, and leaving ends the reply", async ({ page }, info) => {
	// iPhone の Safari で、上下にバーが出ているときの高さ
	if (info.project.name === "phone") await page.setViewportSize({ width: 390, height: 664 });
	// 画面を読み込み直さずに移る
	const go = (path: string) =>
		page.evaluate((to) => {
			history.pushState(null, "", to);
			dispatchEvent(new PopStateEvent("popstate"));
		}, path);
	const cut = async () => {
		const tap = page.getByRole("button", { name: "今のとこ！" });
		const picker = page.getByRole("region", { name: "動画を選ぶ" });
		await expect(tap.or(picker)).toBeVisible();
		if (await picker.isVisible()) await page.locator(".video-list .result").first().click();
		await expect(tap).toBeVisible();
		await page.evaluate(() => {
			(window as unknown as { __ytPlayer: FakePlayer }).__ytPlayer.t = 100;
		});
		await tap.click();
		const terms = page.getByRole("checkbox", { name: /利用規約/ });
		if (await terms.isVisible()) await terms.check();
		await page.getByRole("button", { name: "切り抜く", exact: true }).click();
		await expect(page.getByText("投稿しました")).toBeVisible();
	};
	const undo = async () => {
		await page.getByRole("button", { name: "取り消して直す" }).click();
		await expect(page.getByRole("button", { name: "切り抜く", exact: true })).toBeVisible();
	};

	await page.goto("/post?reply=1");
	await go(`/songs/${SONG}/cut`);
	await cut();
	await expect(page.getByRole("link", { name: "LINE でお返しする" })).toBeInViewport({ ratio: 1 });
	if (info.project.name === "phone") expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
	await page.getByRole("button", { name: "ほかの送り方" }).click();
	await expect(page.getByRole("dialog", { name: "友だちに送る" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "友だちに送る" })).toHaveCount(0);
	await undo();

	await go("/");
	await expect(page.locator(".slide").first()).toBeVisible();
	await go(`/songs/${SONG}/cut`);
	await cut();
	await expect(page.getByRole("link", { name: "LINE でお返しする" })).toHaveCount(0);
	await expect(page.getByRole("link", { name: "フィードで見る" })).toBeVisible();
	await undo();
});
