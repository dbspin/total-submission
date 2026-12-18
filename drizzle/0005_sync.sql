CREATE TABLE `sync_aliases` (
	`table_name` text NOT NULL,
	`remote_id` text NOT NULL,
	`local_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_aliases_remote_idx` ON `sync_aliases` (`table_name`,`remote_id`);--> statement-breakpoint
CREATE TABLE `sync_tombstones` (
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`deleted_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_tombstones_row_idx` ON `sync_tombstones` (`table_name`,`row_id`);--> statement-breakpoint
ALTER TABLE `application_requirements` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `application_requirements` SET `updated_at` = `created_at`;