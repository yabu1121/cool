CREATE TABLE `push_devices` (
	`device_id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`environment` text NOT NULL,
	`author_key` text NOT NULL,
	`user_id` text,
	`reaction` integer DEFAULT true NOT NULL,
	`ranking` integer DEFAULT true NOT NULL,
	`admin` integer DEFAULT true NOT NULL,
	`quiet` integer DEFAULT true NOT NULL,
	`pushed_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_devices_token_idx` ON `push_devices` (`token`);--> statement-breakpoint
CREATE INDEX `push_devices_user_idx` ON `push_devices` (`user_id`);--> statement-breakpoint
CREATE INDEX `push_devices_pushed_idx` ON `push_devices` (`pushed_at`);