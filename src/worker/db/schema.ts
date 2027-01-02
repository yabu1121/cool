import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const MOMENT_KINDS = ["guitar", "bass", "drums", "lyrics", "vocal", "intro", "riff"] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

export const REACTIONS = ["cool", "shimiru", "agaru", "toriha"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const songs = sqliteTable("songs", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	artistId: text("artist_id").notNull(),
	artistName: text("artist_name").notNull(),
	albumName: text("album_name"),
	artworkUrl: text("artwork_url"),
	storeUrl: text("store_url"),
	durationMs: integer("duration_ms"),
	youtubeId: text("youtube_id"),
	videoCheckedAt: integer("video_checked_at", { mode: "timestamp" }),
	verified: integer("verified", { mode: "boolean" }).notNull().default(true),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export const VIDEO_KINDS = ["official", "live", "cover", "other"] as const;

export const songVideos = sqliteTable(
	"song_videos",
	{
		songId: text("song_id")
			.notNull()
			.references(() => songs.id),
		youtubeId: text("youtube_id").notNull(),
		title: text("title").notNull(),
		channel: text("channel").notNull().default(""),
		seconds: integer("seconds"),
		views: integer("views"),
		kind: text("kind", { enum: VIDEO_KINDS }).notNull(),
		// YouTube から最後に取り直した時刻。null なら入れたとき（createdAt）のまま
		refreshedAt: integer("refreshed_at", { mode: "timestamp" }),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [primaryKey({ columns: [t.songId, t.youtubeId] })],
);

export const moments = sqliteTable(
	"moments",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		songId: text("song_id")
			.notNull()
			.references(() => songs.id),
		seconds: integer("seconds").notNull(),
		endSeconds: integer("end_seconds").notNull(),
		youtubeId: text("youtube_id"),
		kind: text("kind", { enum: MOMENT_KINDS }).notNull(),
		body: text("body").notNull().default(""),
		authorName: text("author_name").notNull(),
		likes: integer("agrees").notNull().default(0),
		editToken: text("edit_token").notNull(),
		authorKey: text("author_key"),
		userId: text("user_id"),
		hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
		deleting: integer("deleting", { mode: "boolean" }).notNull().default(false),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [
		index("moments_song_seconds_idx").on(t.songId, t.seconds),
		index("moments_kind_idx").on(t.kind, t.songId),
		index("moments_created_idx").on(t.createdAt),
		index("moments_user_idx").on(t.userId),
		index("moments_song_video_idx").on(t.songId, t.youtubeId),
	],
);

export const reports = sqliteTable(
	"reports",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		momentId: integer("moment_id")
			.notNull()
			.references(() => moments.id),
		reason: text("reason").notNull(),
		reporterKey: text("reporter_key").notNull().default(""),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [
		index("reports_moment_idx").on(t.momentId),
		uniqueIndex("reports_moment_reporter_idx").on(t.momentId, t.reporterKey),
		index("reports_reporter_idx").on(t.reporterKey),
	],
);

export const likes = sqliteTable(
	"likes",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		momentId: integer("moment_id")
			.notNull()
			.references(() => moments.id),
		deviceId: text("device_id").notNull(),
		kind: text("kind", { enum: REACTIONS }).notNull().default("cool"),
		ipKey: text("ip_key"),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [
		uniqueIndex("likes_moment_device_kind_idx").on(t.momentId, t.deviceId, t.kind),
		index("likes_created_idx").on(t.createdAt),
		index("likes_device_idx").on(t.deviceId, t.createdAt),
		index("likes_moment_ip_idx").on(t.momentId, t.kind, t.ipKey),
	],
);

export const DELETE_REASONS = ["unused", "confusing", "missing", "bugs", "privacy", "other_service", "recreate", "other"] as const;

export const pendingDeletions = sqliteTable("pending_deletions", {
	userId: text("user_id").primaryKey(),
	purgeAt: integer("purge_at", { mode: "timestamp" }).notNull(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export const accountDeletions = sqliteTable("account_deletions", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	reasons: text("reasons").notNull().default(""),
	note: text("note").notNull().default(""),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export const contacts = sqliteTable("contacts", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	body: text("body").notNull(),
	replyTo: text("reply_to").notNull().default(""),
	done: integer("done", { mode: "boolean" }).notNull().default(false),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

// まだ Slack に届いていない運営への知らせ。届いたら消す
export const slackOutbox = sqliteTable("slack_outbox", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	text: text("text").notNull(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

// 使われ方の記録（どこで帰っているかを見るため）。actor は端末 ID のハッシュで、元の ID には戻せない。90日で消す
export const EVENT_NAMES = [
	"visit",
	"feed_view",
	"feed_complete",
	"play_tap",
	"play_start",
	"play_fail",
	"post_open",
	"song_open",
	"clip_mark",
	"clip_post",
	"share",
	"share_open",
	"guide",
	"source",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export const events = sqliteTable(
	"events",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		name: text("name", { enum: EVENT_NAMES }).notNull(),
		actor: text("actor").notNull(),
		momentId: integer("moment_id"),
		songId: text("song_id"),
		detail: text("detail").notNull().default(""),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [index("events_created_idx").on(t.createdAt), index("events_name_created_idx").on(t.name, t.createdAt)],
);

// お知らせ。recipient が null のものは全員に（運営から）。それ以外は1人あて（"user:<id>" か、端末から作った切り抜きの author_key）
export const NOTICE_KINDS = ["reaction", "ranking", "admin"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const notices = sqliteTable(
	"notices",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		recipient: text("recipient"),
		kind: text("kind", { enum: NOTICE_KINDS }).notNull(),
		momentId: integer("moment_id"),
		title: text("title").notNull(),
		body: text("body").notNull().default(""),
		// 画面で組み立て直すための中身（リアクションの数・順位など）。JSON
		data: text("data").notNull().default("{}"),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [index("notices_recipient_created_idx").on(t.recipient, t.createdAt), index("notices_kind_moment_idx").on(t.kind, t.momentId, t.createdAt)],
);

// 読んだ・消したの記録。読んだ人の鍵ごと（全員あてのお知らせも、人ごとに既読を持つため）
export const noticeReads = sqliteTable(
	"notice_reads",
	{
		noticeId: integer("notice_id")
			.notNull()
			.references(() => notices.id, { onDelete: "cascade" }),
		readerKey: text("reader_key").notNull(),
		hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [primaryKey({ columns: [t.noticeId, t.readerKey] }), index("notice_reads_reader_idx").on(t.readerKey)],
);

// 新しくなったこと（リリースノート）。版ごとに1行
export const releases = sqliteTable("releases", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	version: text("version").notNull().unique(),
	title: text("title").notNull(),
	// 変わったことの箇条書き。JSON の文字列の配列
	items: text("items").notNull().default("[]"),
	publishedAt: integer("published_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export * from "./auth-schema";

// コレクションの「自分の棚」。ログインしている人が名前を付けて作り、曲（ジャケット）を並べる。
// owner_key は user:<id>（ログインしている人だけが持てる）
export const shelves = sqliteTable(
	"shelves",
	{
		id: text("id").primaryKey(),
		ownerKey: text("owner_key").notNull(),
		name: text("name").notNull(),
		position: integer("position").notNull(),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [index("shelves_owner_idx").on(t.ownerKey, t.position)],
);

// 棚に置いた曲。1つの棚に同じ曲は1回だけ。別の棚には何回でも置ける
export const shelfItems = sqliteTable(
	"shelf_items",
	{
		shelfId: text("shelf_id")
			.notNull()
			.references(() => shelves.id, { onDelete: "cascade" }),
		songId: text("song_id").notNull(),
		// 保存したときに聴いていた切り抜き。コレクションから置いた曲にはない。元の切り抜きは消えることがあるので、参照の制約は付けない
		momentId: integer("moment_id"),
		position: integer("position").notNull(),
	},
	(t) => [primaryKey({ columns: [t.shelfId, t.songId] }), index("shelf_items_shelf_idx").on(t.shelfId, t.position)],
);

// 「保存した曲」。フィードで保存を押すと、まずここに入る。1人につき同じ曲は1回だけ。
// owner_key は user:<id>、ログインしていない人は端末の番号（likes.device_id と同じ決まり）
export const savedSongs = sqliteTable(
	"saved_songs",
	{
		ownerKey: text("owner_key").notNull(),
		songId: text("song_id").notNull(),
		// shelf_items.moment_id と同じ
		momentId: integer("moment_id"),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [primaryKey({ columns: [t.ownerKey, t.songId] }), index("saved_songs_owner_created_idx").on(t.ownerKey, t.createdAt)],
);

// プッシュを受け取る端末。1端末に1行（APNs のトークンも1つの端末にだけ付く）。
// author_key は端末から作った切り抜きの鍵、user_id は登録したときにログインしていた人。この2つあてのお知らせを送る
export const PUSH_ENVIRONMENTS = ["sandbox", "production"] as const;

export const pushDevices = sqliteTable(
	"push_devices",
	{
		deviceId: text("device_id").primaryKey(),
		token: text("token").notNull(),
		environment: text("environment", { enum: PUSH_ENVIRONMENTS }).notNull(),
		authorKey: text("author_key").notNull(),
		userId: text("user_id"),
		// 知らせること。端末の設定と同じ
		reaction: integer("reaction", { mode: "boolean" }).notNull().default(true),
		ranking: integer("ranking", { mode: "boolean" }).notNull().default(true),
		admin: integer("admin", { mode: "boolean" }).notNull().default(true),
		// 夜（日本時間 23:00〜8:00）は送らず、朝にまとめる
		quiet: integer("quiet", { mode: "boolean" }).notNull().default(true),
		// ここまでに出たお知らせは送り終えた（送らずに済ませたものも含む）
		pushedAt: integer("pushed_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
		updatedAt: integer("updated_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [uniqueIndex("push_devices_token_idx").on(t.token), index("push_devices_user_idx").on(t.userId), index("push_devices_pushed_idx").on(t.pushedAt)],
);
