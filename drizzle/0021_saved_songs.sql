CREATE TABLE `saved_songs` (
	`owner_key` text NOT NULL,
	`song_id` text NOT NULL,
	`moment_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`owner_key`, `song_id`)
);
--> statement-breakpoint
CREATE INDEX `saved_songs_owner_created_idx` ON `saved_songs` (`owner_key`,`created_at`);--> statement-breakpoint
ALTER TABLE `shelf_items` ADD `moment_id` integer;