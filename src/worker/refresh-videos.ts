import type { VideoDetail } from "./youtube";

// YouTube の決まりで、取ってきた情報（題名・長さ・再生数など）は30日を超えて持てない。取り直すか、消す。
// 失敗しても次の毎時の回でやり直せるよう、5日早く始める
// https://developers.google.com/youtube/terms/developer-policies の III.E.4
const REFRESH_AFTER_S = 25 * 24 * 60 * 60;
// videos.list で一度に聞ける数。毎時1回なので、1日に1200本まで追いつく
const BATCH = 50;

export const refreshVideos = async (env: { DB: D1Database }, fetchDetails: (ids: string[]) => Promise<Map<string, VideoDetail>>, now = Date.now()) => {
	const at = Math.floor(now / 1000);
	const old = await env.DB.prepare(
		"SELECT youtube_id AS id FROM song_videos WHERE coalesce(refreshed_at, created_at) < ?1 GROUP BY youtube_id ORDER BY min(coalesce(refreshed_at, created_at)) LIMIT ?2",
	)
		.bind(at - REFRESH_AFTER_S, BATCH)
		.all<{ id: string }>();
	const ids = old.results.map((r) => r.id);
	if (ids.length === 0) return;
	const details = await fetchDetails(ids);
	await env.DB.batch(
		ids.map((id) => {
			const d = details.get(id);
			// 非公開になった・消えた動画。切り抜きが指しているかもしれないので行は残し、YouTube から取った中身だけを消す
			if (!d) {
				return env.DB.prepare(
					"UPDATE song_videos SET title = (SELECT title FROM songs WHERE songs.id = song_id), channel = '', seconds = NULL, views = NULL, refreshed_at = ?2 WHERE youtube_id = ?1",
				).bind(id, at);
			}
			// ローマ字の題名は、入れたときに曲名へ直してある（pickVideos）。そのままにしないと、一覧から外れる
			return env.DB.prepare(
				"UPDATE song_videos SET title = CASE WHEN title = (SELECT title FROM songs WHERE songs.id = song_id) THEN title ELSE ?2 END, channel = ?3, seconds = ?4, views = ?5, refreshed_at = ?6 WHERE youtube_id = ?1",
			).bind(id, d.title, d.channel, d.seconds, d.views, at);
		}),
	);
};
