CREATE TABLE `focus_log` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`action` text NOT NULL,
	`until` integer,
	`label` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `focus_log_subject_idx` ON `focus_log` (`subject_type`,`subject_id`);--> statement-breakpoint
CREATE INDEX `focus_log_created_idx` ON `focus_log` (`created_at`);