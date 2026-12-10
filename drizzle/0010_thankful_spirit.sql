CREATE TABLE `pending_deletions` (
	`user_id` text PRIMARY KEY NOT NULL,
	`purge_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `moments` ADD `deleting` integer DEFAULT false NOT NULL;