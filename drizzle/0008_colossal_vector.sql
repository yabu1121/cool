ALTER TABLE `likes` ADD `ip_key` text;--> statement-breakpoint
CREATE INDEX `likes_moment_ip_idx` ON `likes` (`moment_id`,`kind`,`ip_key`);