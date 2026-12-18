CREATE TABLE `project_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`outlet` text NOT NULL,
	`kind` text DEFAULT 'publication' NOT NULL,
	`status` text DEFAULT 'sent' NOT NULL,
	`submitted_at` integer,
	`responded_at` integer,
	`fee_cents` integer,
	`response` text,
	`url` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_submissions_project_idx` ON `project_submissions` (`project_id`);--> statement-breakpoint
CREATE INDEX `project_submissions_status_idx` ON `project_submissions` (`status`);