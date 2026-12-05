PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_rounds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`match_id` integer NOT NULL,
	`round_number` integer NOT NULL,
	`game_type` text NOT NULL,
	`winner_id` integer NOT NULL,
	`points` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`duration_seconds` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`winner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rounds_points_valid" CHECK("__new_rounds"."points" in (1, 2, 3))
);
--> statement-breakpoint
INSERT INTO `__new_rounds`("id", "match_id", "round_number", "game_type", "winner_id", "points", "started_at", "ended_at", "duration_seconds", "created_at") SELECT "id", "match_id", "round_number", "game_type", "winner_id", "points", "started_at", "ended_at", "duration_seconds", "created_at" FROM `rounds`;--> statement-breakpoint
DROP TABLE `rounds`;--> statement-breakpoint
ALTER TABLE `__new_rounds` RENAME TO `rounds`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `rounds_match_number_idx` ON `rounds` (`match_id`,`round_number`);--> statement-breakpoint
CREATE INDEX `rounds_winner_idx` ON `rounds` (`winner_id`);--> statement-breakpoint
ALTER TABLE `opponent_stats` ADD `player_a_backgammons` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `opponent_stats` ADD `player_b_backgammons` integer DEFAULT 0 NOT NULL;