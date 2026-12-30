ALTER TABLE `matches` ADD `player1_ask_points` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `matches` ADD `player2_ask_points` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `matches` ADD `player1_ask_final` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `matches` ADD `player2_ask_final` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `matches` ADD `waiting` text;--> statement-breakpoint
ALTER TABLE `users` ADD `ask_join` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `ask_final` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `ask_points` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `ask_match` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Phones also hear about questions that wait for an answer, and what people want to be asked.
DROP TRIGGER `matches_sync_update`;
--> statement-breakpoint
CREATE TRIGGER `matches_sync_update` AFTER UPDATE ON `matches` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`player1_id` IS NOT NEW.`player1_id` OR OLD.`player2_id` IS NOT NEW.`player2_id` OR OLD.`status` IS NOT NEW.`status` OR OLD.`target_score` IS NOT NEW.`target_score` OR OLD.`winner_id` IS NOT NEW.`winner_id` OR OLD.`player1_score` IS NOT NEW.`player1_score` OR OLD.`player2_score` IS NOT NEW.`player2_score` OR OLD.`player1_rounds` IS NOT NEW.`player1_rounds` OR OLD.`player2_rounds` IS NOT NEW.`player2_rounds` OR OLD.`rounds_played` IS NOT NEW.`rounds_played` OR OLD.`started_at` IS NOT NEW.`started_at` OR OLD.`ended_at` IS NOT NEW.`ended_at` OR OLD.`duration_seconds` IS NOT NEW.`duration_seconds` OR OLD.`paused_at` IS NOT NEW.`paused_at` OR OLD.`paused_ms` IS NOT NEW.`paused_ms` OR OLD.`round_started_at` IS NOT NEW.`round_started_at` OR OLD.`round_paused_ms` IS NOT NEW.`round_paused_ms` OR OLD.`next_game_type` IS NOT NEW.`next_game_type` OR OLD.`created_by_id` IS NOT NEW.`created_by_id` OR OLD.`player1_ask_points` IS NOT NEW.`player1_ask_points` OR OLD.`player2_ask_points` IS NOT NEW.`player2_ask_points` OR OLD.`player1_ask_final` IS NOT NEW.`player1_ask_final` OR OLD.`player2_ask_final` IS NOT NEW.`player2_ask_final` OR OLD.`waiting` IS NOT NEW.`waiting`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('matches', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
DROP TRIGGER `users_sync_update`;
--> statement-breakpoint
CREATE TRIGGER `users_sync_update` AFTER UPDATE ON `users` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`name` IS NOT NEW.`name` OR OLD.`first_name` IS NOT NEW.`first_name` OR OLD.`last_name` IS NOT NEW.`last_name` OR OLD.`last_name_public` IS NOT NEW.`last_name_public` OR OLD.`username` IS NOT NEW.`username` OR (OLD.`password_hash` IS NULL) IS NOT (NEW.`password_hash` IS NULL) OR OLD.`role` IS NOT NEW.`role` OR OLD.`added_by_id` IS NOT NEW.`added_by_id` OR OLD.`no_account` IS NOT NEW.`no_account` OR OLD.`avatar_version` IS NOT NEW.`avatar_version` OR OLD.`ask_join` IS NOT NEW.`ask_join` OR OLD.`ask_final` IS NOT NEW.`ask_final` OR OLD.`ask_points` IS NOT NEW.`ask_points` OR OLD.`ask_match` IS NOT NEW.`ask_match`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('users', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
