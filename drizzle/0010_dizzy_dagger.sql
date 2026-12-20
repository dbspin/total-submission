CREATE TABLE `activity_log` (
	`id` text PRIMARY KEY NOT NULL,
	`space_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`label` text NOT NULL,
	`context` text,
	`action` text NOT NULL,
	`member` text NOT NULL,
	`mine` integer DEFAULT false NOT NULL,
	`at` integer NOT NULL,
	`fields` text DEFAULT '[]' NOT NULL,
	`before_json` text,
	`after_json` text,
	`note` text,
	`restored_at` integer
);
--> statement-breakpoint
CREATE INDEX `activity_log_at_idx` ON `activity_log` (`at`);--> statement-breakpoint
CREATE INDEX `activity_log_space_idx` ON `activity_log` (`space_id`);--> statement-breakpoint
CREATE TABLE `shared_logged` (
	`space_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`content` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_logged_row_idx` ON `shared_logged` (`space_id`,`table_name`,`row_id`);