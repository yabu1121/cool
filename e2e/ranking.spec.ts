import { expect, test } from "./fixtures";

test("種類は横に並ぶ札で選び、押すとその種類で絞る", async ({ page }) => {
	await page.goto("/ranking?period=all");
	const kinds = page.getByRole("group", { name: "種類" });
	await expect(kinds.getByRole("button", { name: "すべて" })).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("combobox")).toHaveCount(0);
	await kinds.getByRole("button", { name: "イントロ" }).click();
	await expect(page).toHaveURL(/kind=intro/);
	await expect(kinds.getByRole("button", { name: "イントロ" })).toHaveAttribute("aria-pressed", "true");
});

test("1〜3位は表彰台に並び、数はアイコンと数だけ（+ を付けない）", async ({ page }) => {
	await page.goto("/ranking?period=all");
	const podium = page.getByRole("region", { name: "上位3つ" });
	await expect(podium.getByRole("link", { name: /^1位 / })).toBeVisible();
	await expect(podium.getByText(/^\+\d+$/)).toHaveCount(0);
	await expect(podium.getByLabel(/^リアクション \d+$/).first()).toBeVisible();
});

test("曲のランキングは、数を切り抜きの本数で出す", async ({ page }) => {
	await page.goto("/ranking?type=songs&period=all");
	await expect(page.getByText("切り抜きが多い曲")).toBeVisible();
	await expect(
		page
			.getByRole("region", { name: "上位3つ" })
			.getByLabel(/^切り抜き \d+本$/)
			.first(),
	).toBeVisible();
});

test("絞った種類にまだないときは、表彰台の形を残して、その種類で切り抜くボタンを出す", async ({ page }) => {
	await page.goto("/ranking?kind=bass");
	const podium = page.getByRole("region", { name: "上位3つ" });
	await expect(podium.getByText("まだありません")).toHaveCount(3);
	await expect(page.getByText(/今週の「ベース」の切り抜きは/)).toBeVisible();
	await expect(page.getByRole("link", { name: "ベースで切り抜く" })).toHaveAttribute("href", "/post");
});

test("ランキングの API は offset と limit で続きを返し、100位までで止まる", { tag: "@once" }, async ({ request }) => {
	const ok = await request.get("/api/ranking?type=moments&period=all&offset=0&limit=50");
	expect(ok.status()).toBe(200);
	const body = (await ok.json()) as { moments: unknown[]; hasMore: boolean };
	expect(body.moments.length).toBeLessThanOrEqual(50);
	expect(typeof body.hasMore).toBe("boolean");
	// 99位から50件を頼んでも、100位までしか返さず、続きはない
	const tail = (await (await request.get("/api/ranking?type=songs&period=all&offset=99&limit=50")).json()) as { songs: unknown[]; hasMore: boolean };
	expect(tail.songs.length).toBeLessThanOrEqual(1);
	expect(tail.hasMore).toBe(false);
	for (const q of ["offset=100", "offset=-1", "limit=0", "limit=51", "offset=1.5"]) expect((await request.get(`/api/ranking?${q}`)).status()).toBe(400);
});

// 100位までの切り抜きを、頼まれた offset から30件ずつ返す
const fakeRanking = (offset: number) => {
	const n = Math.min(30, 100 - offset);
	return {
		since: null,
		hasMore: offset + n < 100,
		moments: Array.from({ length: n }, (_, i) => {
			const r = offset + i + 1;
			return {
				id: 20000 + r,
				songId: `rank-${r}`,
				seconds: 10,
				endSeconds: 30,
				youtubeId: `rk${r}`,
				kind: "vocal",
				body: "",
				likes: 200 - r,
				periodLikes: 200 - r,
				authorKey: null,
				createdAt: new Date().toISOString(),
				reactions: {},
				song: {
					id: `rank-${r}`,
					title: `曲${r}`,
					artistId: "a",
					artistName: "テスト",
					albumName: null,
					artworkUrl: null,
					storeUrl: null,
					durationMs: 200_000,
					youtubeId: `rk${r}`,
				},
			};
		}),
	};
};

test("4位からの一覧は、下までスクロールすると続きを読み足し、100位まで出す", async ({ page, isMobile }) => {
	const offsets: number[] = [];
	await page.route("**/api/ranking?**", (r) => {
		const offset = Number(new URL(r.request().url()).searchParams.get("offset") ?? 0);
		offsets.push(offset);
		return r.fulfill({ json: fakeRanking(offset) });
	});
	await page.goto("/ranking?period=all");
	const list = page.locator(".rk-list ol");
	await expect(list.getByText("曲30", { exact: true })).toBeVisible();
	for (let i = 0; i < 12 && !(await list.getByText("曲100", { exact: true }).count()); i++) {
		if (isMobile) await page.mouse.wheel(0, 4000);
		else await list.evaluate((el) => el.scrollBy(0, 4000));
		await page.waitForTimeout(300);
	}
	await expect(list.getByText("曲100", { exact: true })).toBeAttached();
	expect(offsets).toEqual([0, 30, 60, 90]);
	await expect(list.locator(".rk-more")).toHaveCount(0);
});

test("スマホのブラウザは、ランキングも下に引っぱって読み直せる", async ({ page, isMobile }) => {
	test.skip(!isMobile, "スマホだけ");
	let n = 0;
	await page.route("**/api/ranking?**", (r) => {
		n += 1;
		return r.fulfill({ json: fakeRanking(0) });
	});
	await page.goto("/ranking?period=all");
	await expect(page.getByText("曲10", { exact: true })).toBeVisible();
	const before = n;
	const cdp = await page.context().newCDPSession(page);
	const pt = (y: number) => [{ x: 195, y, id: 1 }];
	await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(300) });
	for (let i = 1; i <= 12; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(300 + i * 22) });
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await expect.poll(() => n).toBeGreaterThan(before);
});
