CREATE TABLE `applied_commands` (
	`id` text PRIMARY KEY NOT NULL,
	`applied_at` integer NOT NULL,
	`result` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `change_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tbl` text NOT NULL,
	`uid` text NOT NULL,
	`op` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `change_log_uid_idx` ON `change_log` (`tbl`,`uid`);--> statement-breakpoint
ALTER TABLE `matches` ADD `uid` text;--> statement-breakpoint
CREATE UNIQUE INDEX `matches_uid_unique` ON `matches` (`uid`);--> statement-breakpoint
ALTER TABLE `rounds` ADD `uid` text;--> statement-breakpoint
CREATE UNIQUE INDEX `rounds_uid_unique` ON `rounds` (`uid`);--> statement-breakpoint
ALTER TABLE `users` ADD `uid` text;--> statement-breakpoint
CREATE UNIQUE INDEX `users_uid_unique` ON `users` (`uid`);
--> statement-breakpoint
-- Give every existing row a permanent sync id (a random v4 UUID).
UPDATE `users` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `uid` IS NULL;
--> statement-breakpoint
UPDATE `matches` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `uid` IS NULL;
--> statement-breakpoint
UPDATE `rounds` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `uid` IS NULL;
--> statement-breakpoint
-- Change tracking for sync. Triggers (not app code) record every change, so
-- nothing can be missed. Updates only count when a synced column really
-- changed, so recomputing totals that come out the same records nothing.
CREATE TRIGGER `users_sync_fill_uid` AFTER INSERT ON `users` WHEN NEW.`uid` IS NULL BEGIN
  UPDATE `users` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `users_sync_insert` AFTER INSERT ON `users` WHEN NEW.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('users', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `users_sync_update` AFTER UPDATE ON `users` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`name` IS NOT NEW.`name` OR OLD.`username` IS NOT NEW.`username` OR OLD.`role` IS NOT NEW.`role` OR OLD.`avatar_version` IS NOT NEW.`avatar_version`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('users', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `users_sync_delete` AFTER DELETE ON `users` WHEN OLD.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('users', OLD.`uid`, 'delete', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `matches_sync_fill_uid` AFTER INSERT ON `matches` WHEN NEW.`uid` IS NULL BEGIN
  UPDATE `matches` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `matches_sync_insert` AFTER INSERT ON `matches` WHEN NEW.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('matches', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `matches_sync_update` AFTER UPDATE ON `matches` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`player1_id` IS NOT NEW.`player1_id` OR OLD.`player2_id` IS NOT NEW.`player2_id` OR OLD.`status` IS NOT NEW.`status` OR OLD.`target_score` IS NOT NEW.`target_score` OR OLD.`winner_id` IS NOT NEW.`winner_id` OR OLD.`player1_score` IS NOT NEW.`player1_score` OR OLD.`player2_score` IS NOT NEW.`player2_score` OR OLD.`player1_rounds` IS NOT NEW.`player1_rounds` OR OLD.`player2_rounds` IS NOT NEW.`player2_rounds` OR OLD.`rounds_played` IS NOT NEW.`rounds_played` OR OLD.`started_at` IS NOT NEW.`started_at` OR OLD.`ended_at` IS NOT NEW.`ended_at` OR OLD.`duration_seconds` IS NOT NEW.`duration_seconds` OR OLD.`paused_at` IS NOT NEW.`paused_at` OR OLD.`paused_ms` IS NOT NEW.`paused_ms` OR OLD.`round_started_at` IS NOT NEW.`round_started_at` OR OLD.`round_paused_ms` IS NOT NEW.`round_paused_ms` OR OLD.`next_game_type` IS NOT NEW.`next_game_type` OR OLD.`created_by_id` IS NOT NEW.`created_by_id`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('matches', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `matches_sync_delete` AFTER DELETE ON `matches` WHEN OLD.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('matches', OLD.`uid`, 'delete', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `rounds_sync_fill_uid` AFTER INSERT ON `rounds` WHEN NEW.`uid` IS NULL BEGIN
  UPDATE `rounds` SET `uid` = (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `rounds_sync_insert` AFTER INSERT ON `rounds` WHEN NEW.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('rounds', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `rounds_sync_update` AFTER UPDATE ON `rounds` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`match_id` IS NOT NEW.`match_id` OR OLD.`round_number` IS NOT NEW.`round_number` OR OLD.`game_type` IS NOT NEW.`game_type` OR OLD.`winner_id` IS NOT NEW.`winner_id` OR OLD.`points` IS NOT NEW.`points` OR OLD.`started_at` IS NOT NEW.`started_at` OR OLD.`ended_at` IS NOT NEW.`ended_at` OR OLD.`duration_seconds` IS NOT NEW.`duration_seconds`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('rounds', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `rounds_sync_delete` AFTER DELETE ON `rounds` WHEN OLD.`uid` IS NOT NULL BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('rounds', OLD.`uid`, 'delete', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
CREATE TRIGGER `avatars_sync_insert` AFTER INSERT ON `avatars` BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`)
  SELECT 'avatars', `uid`, 'upsert', (unixepoch('subsec') * 1000) FROM `users` WHERE `id` = NEW.`user_id` AND `uid` IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER `avatars_sync_update` AFTER UPDATE ON `avatars` BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`)
  SELECT 'avatars', `uid`, 'upsert', (unixepoch('subsec') * 1000) FROM `users` WHERE `id` = NEW.`user_id` AND `uid` IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER `avatars_sync_delete` AFTER DELETE ON `avatars` BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`)
  SELECT 'avatars', `uid`, 'delete', (unixepoch('subsec') * 1000) FROM `users` WHERE `id` = OLD.`user_id` AND `uid` IS NOT NULL;
END;
