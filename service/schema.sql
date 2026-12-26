CREATE TABLE IF NOT EXISTS `goods` (
	`id` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`digest` blob NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `orders_digest_unique` ON `orders` (`digest`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `profile` (
	`name` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
