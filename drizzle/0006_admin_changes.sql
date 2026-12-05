CREATE TABLE `admin_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`actor_name` text NOT NULL,
	`summary` text NOT NULL,
	`scope` text NOT NULL,
	`before` text NOT NULL,
	`after` text NOT NULL,
	`reverted_at` integer,
	`reverted_by` text
);
