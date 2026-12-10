ALTER TABLE `moments` ADD `youtube_id` text;--> statement-breakpoint
CREATE INDEX `moments_song_video_idx` ON `moments` (`song_id`,`youtube_id`);--> statement-breakpoint
UPDATE `moments` SET `youtube_id` = (SELECT `youtube_id` FROM `songs` WHERE `songs`.`id` = `moments`.`song_id`) WHERE `youtube_id` IS NULL;
