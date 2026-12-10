ALTER TABLE `reports` ADD `reporter_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `reports_moment_reporter_idx` ON `reports` (`moment_id`,`reporter_key`);