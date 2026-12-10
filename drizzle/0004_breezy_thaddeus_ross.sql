DROP INDEX `likes_moment_device_idx`;--> statement-breakpoint
ALTER TABLE `likes` ADD `kind` text DEFAULT 'cool' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `likes_moment_device_kind_idx` ON `likes` (`moment_id`,`device_id`,`kind`);--> statement-breakpoint
CREATE INDEX `likes_device_idx` ON `likes` (`device_id`,`created_at`);