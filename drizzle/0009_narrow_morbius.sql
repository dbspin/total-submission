CREATE TABLE `shared_base` (
	`space_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_base_row_idx` ON `shared_base` (`space_id`,`table_name`,`row_id`);--> statement-breakpoint
CREATE TABLE `shared_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`space_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`label` text NOT NULL,
	`local_json` text NOT NULL,
	`remote_json` text NOT NULL,
	`remote_member` text NOT NULL,
	`remote_updated_at` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`resolved_at` integer,
	`choice` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_conflicts_row_idx` ON `shared_conflicts` (`space_id`,`table_name`,`row_id`);--> statement-breakpoint
CREATE TABLE `shared_spaces` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'project' NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`folder` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_sync_at` integer,
	`last_message` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_spaces_project_idx` ON `shared_spaces` (`project_id`);