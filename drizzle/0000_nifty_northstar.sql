CREATE TABLE `moments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`song_id` text NOT NULL,
	`seconds` integer NOT NULL,
	`end_seconds` integer NOT NULL,
	`kind` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`author_name` text NOT NULL,
	`agrees` integer DEFAULT 0 NOT NULL,
	`edit_token` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `moments_song_seconds_idx` ON `moments` (`song_id`,`seconds`);--> statement-breakpoint
CREATE INDEX `moments_kind_idx` ON `moments` (`kind`,`song_id`);--> statement-breakpoint
CREATE INDEX `moments_created_idx` ON `moments` (`created_at`);--> statement-breakpoint
CREATE TABLE `songs` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`artist_id` text NOT NULL,
	`artist_name` text NOT NULL,
	`album_name` text,
	`artwork_url` text,
	`store_url` text,
	`duration_ms` integer,
	`youtube_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
