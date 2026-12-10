CREATE TABLE `likes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`moment_id` integer NOT NULL,
	`device_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`moment_id`) REFERENCES `moments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `likes_moment_device_idx` ON `likes` (`moment_id`,`device_id`);--> statement-breakpoint
CREATE INDEX `likes_created_idx` ON `likes` (`created_at`);