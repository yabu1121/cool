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

// 使われ方の記録（どこで帰っているかを見るため）。actor は端末 ID のハッシュで、元の ID には戻せない。90日で消す
export const EVENT_NAMES = ["visit", "feed_view", "feed_complete", "post_open", "song_open", "clip_mark", "clip_post", "share", "share_open"] as const;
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

export * from "./auth-schema";
