CREATE TABLE `links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`hash` text NOT NULL,
	`created_by_id` integer NOT NULL,
	`role` text DEFAULT 'player' NOT NULL,
	`for_id` integer,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`cancelled_at` integer,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`for_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `links_hash_unique` ON `links` (`hash`);--> statement-breakpoint
CREATE INDEX `links_created_by_idx` ON `links` (`created_by_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
DROP INDEX `users_name_unique`;--> statement-breakpoint
DROP INDEX `users_username_unique`;--> statement-breakpoint
ALTER TABLE `users` ADD `first_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD `last_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD `last_name_public` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `added_by_id` integer REFERENCES users(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `users` ADD `no_account` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `invited_by_id` integer REFERENCES users(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `users` ADD `joined_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `username_notice` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Phones now also get first names, numbers, public last names and who has no account yet.
DROP TRIGGER `users_sync_update`;
--> statement-breakpoint
CREATE TRIGGER `users_sync_update` AFTER UPDATE ON `users` WHEN NEW.`uid` IS NOT NULL AND (OLD.`uid` IS NOT NEW.`uid` OR OLD.`name` IS NOT NEW.`name` OR OLD.`first_name` IS NOT NEW.`first_name` OR OLD.`last_name` IS NOT NEW.`last_name` OR OLD.`last_name_public` IS NOT NEW.`last_name_public` OR OLD.`username` IS NOT NEW.`username` OR (OLD.`password_hash` IS NULL) IS NOT (NEW.`password_hash` IS NULL) OR OLD.`role` IS NOT NEW.`role` OR OLD.`added_by_id` IS NOT NEW.`added_by_id` OR OLD.`no_account` IS NOT NEW.`no_account` OR OLD.`avatar_version` IS NOT NEW.`avatar_version`) BEGIN
  INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) VALUES ('users', NEW.`uid`, 'upsert', (unixepoch('subsec') * 1000));
END;
--> statement-breakpoint
-- Every phone fetches everyone once more, now with those fields.
INSERT INTO `change_log` (`tbl`, `uid`, `op`, `at`) SELECT 'users', `uid`, 'upsert', (unixepoch('subsec') * 1000) FROM `users` WHERE `uid` IS NOT NULL;
