CREATE TABLE `matches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player1_id` integer NOT NULL,
	`player2_id` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`target_score` integer,
	`winner_id` integer,
	`player1_score` integer DEFAULT 0 NOT NULL,
	`player2_score` integer DEFAULT 0 NOT NULL,
	`player1_rounds` integer DEFAULT 0 NOT NULL,
	`player2_rounds` integer DEFAULT 0 NOT NULL,
	`rounds_played` integer DEFAULT 0 NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`duration_seconds` integer,
	`paused_at` integer,
	`paused_ms` integer DEFAULT 0 NOT NULL,
	`round_started_at` integer NOT NULL,
	`round_paused_ms` integer DEFAULT 0 NOT NULL,
	`next_game_type` text DEFAULT 'portes' NOT NULL,
	`created_by_id` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`player1_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`player2_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`winner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "matches_distinct_players" CHECK("matches"."player1_id" <> "matches"."player2_id")
);
--> statement-breakpoint
CREATE INDEX `matches_player1_idx` ON `matches` (`player1_id`);--> statement-breakpoint
CREATE INDEX `matches_player2_idx` ON `matches` (`player2_id`);--> statement-breakpoint
CREATE INDEX `matches_status_idx` ON `matches` (`status`);--> statement-breakpoint
CREATE TABLE `opponent_stats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player_a_id` integer NOT NULL,
	`player_b_id` integer NOT NULL,
	`matches_played` integer DEFAULT 0 NOT NULL,
	`player_a_match_wins` integer DEFAULT 0 NOT NULL,
	`player_b_match_wins` integer DEFAULT 0 NOT NULL,
	`rounds_played` integer DEFAULT 0 NOT NULL,
	`player_a_rounds_won` integer DEFAULT 0 NOT NULL,
	`player_b_rounds_won` integer DEFAULT 0 NOT NULL,
	`player_a_score` integer DEFAULT 0 NOT NULL,
	`player_b_score` integer DEFAULT 0 NOT NULL,
	`player_a_gammons` integer DEFAULT 0 NOT NULL,
	`player_b_gammons` integer DEFAULT 0 NOT NULL,
	`player_a_longest_streak` integer DEFAULT 0 NOT NULL,
	`player_b_longest_streak` integer DEFAULT 0 NOT NULL,
	`current_streak_player_id` integer,
	`current_streak` integer DEFAULT 0 NOT NULL,
	`total_duration_seconds` integer DEFAULT 0 NOT NULL,
	`last_played_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_a_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_b_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "opponent_stats_ordered" CHECK("opponent_stats"."player_a_id" < "opponent_stats"."player_b_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `opponent_stats_pair_idx` ON `opponent_stats` (`player_a_id`,`player_b_id`);--> statement-breakpoint
CREATE TABLE `rounds` (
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
	CONSTRAINT "rounds_points_valid" CHECK("rounds"."points" in (1, 2))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rounds_match_number_idx` ON `rounds` (`match_id`,`round_number`);--> statement-breakpoint
CREATE INDEX `rounds_winner_idx` ON `rounds` (`winner_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`username` text,
	`password_hash` text,
	`role` text DEFAULT 'player' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_name_unique` ON `users` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);