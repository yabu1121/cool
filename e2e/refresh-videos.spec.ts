import { expect, test } from "@playwright/test";
import { getPlatformProxy } from "wrangler";
import { refreshVideos } from "../src/worker/refresh-videos";

// DB だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "DB なので1回だけ"));

const DAY = 24 * 60 * 60;
const now = Date.parse("2026-12-29T00:00:00Z");
const at = now / 1000;

test("refreshes old YouTube data and clears what YouTube no longer returns", async () => {
	// ほかのテストの DB と混ざらないように、その場だけの DB で確かめる
	const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
	try {
		await env.DB.batch([
			env.DB.prepare("CREATE TABLE songs (id TEXT PRIMARY KEY, title TEXT)"),
			env.DB.prepare(
				"CREATE TABLE song_videos (song_id TEXT, youtube_id TEXT, title TEXT, channel TEXT, seconds INTEGER, views INTEGER, kind TEXT, created_at INTEGER, refreshed_at INTEGER)",
			),
			env.DB.prepare("INSERT INTO songs VALUES ('1', '曲')"),
			env.DB.prepare(
				`INSERT INTO song_videos VALUES
				('1', 'old', '曲 MV', 'a', 100, 1, 'official', ${at - 26 * DAY}, NULL),
				('1', 'romaji', '曲', 'a', 100, 1, 'official', ${at - 26 * DAY}, NULL),
				('1', 'gone', '曲 Live', 'a', 100, 1, 'live', ${at - 90 * DAY}, ${at - 26 * DAY}),
				('1', 'fresh', '曲 Cover', 'a', 100, 1, 'cover', ${at - 90 * DAY}, ${at - 2 * DAY})`,
			),
		]);
		const asked: string[][] = [];
		const detail = (title: string) => ({ title, channel: "b", seconds: 101, views: 2, description: "" });
		const fetchDetails = async (ids: string[]) => {
			asked.push([...ids].sort());
			return new Map([
				["old", detail("曲 MV (4K)")],
				["romaji", detail("Kyoku")],
			]);
		};
		await refreshVideos(env, fetchDetails, now);
		await refreshVideos(env, fetchDetails, now);
		expect(asked).toEqual([["gone", "old", "romaji"]]);
		const { results } = await env.DB.prepare("SELECT youtube_id AS id, title, channel, seconds, views, refreshed_at AS at FROM song_videos ORDER BY id").all();
		expect(results).toEqual([
			{ id: "fresh", title: "曲 Cover", channel: "a", seconds: 100, views: 1, at: at - 2 * DAY },
			{ id: "gone", title: "曲", channel: "", seconds: null, views: null, at },
			{ id: "old", title: "曲 MV (4K)", channel: "b", seconds: 101, views: 2, at },
			{ id: "romaji", title: "曲", channel: "b", seconds: 101, views: 2, at },
		]);
	} finally {
		await dispose();
	}
});
