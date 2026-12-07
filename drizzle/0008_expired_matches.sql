CREATE TABLE `expired_matches` (
	`uid` text PRIMARY KEY NOT NULL,
	`row` text NOT NULL,
	`ended_at` integer,
	`at` integer NOT NULL
);
