-- 曲名と合わない動画が自動で付いていた3曲（あ／ただ／あいうえおんがく♬）から動画を外す。切り抜きがある曲には触らない
UPDATE `songs` SET `youtube_id` = NULL WHERE `id` IN ('1443371955', '1764019307', '679519140') AND NOT EXISTS (SELECT 1 FROM `moments` WHERE `moments`.`song_id` = `songs`.`id`);
