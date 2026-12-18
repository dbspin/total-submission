CREATE TABLE `requirement_template_items` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`label` text NOT NULL,
	`kind` text DEFAULT 'document' NOT NULL,
	`word_limit` integer,
	`char_limit` integer,
	`notes` text,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `requirement_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `requirement_template_items_template_idx` ON `requirement_template_items` (`template_id`,`position`);--> statement-breakpoint
CREATE TABLE `requirement_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`subject_kind` text DEFAULT 'any' NOT NULL,
	`description` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `requirement_templates_key_idx` ON `requirement_templates` (`key`);--> statement-breakpoint
ALTER TABLE `applications` ADD `job_id` text REFERENCES jobs(id);--> statement-breakpoint
ALTER TABLE `applications` ADD `subject_kind` text DEFAULT 'funding' NOT NULL;--> statement-breakpoint
ALTER TABLE `applications` ADD `organisation` text;--> statement-breakpoint
ALTER TABLE `applications` ADD `source_url` text;--> statement-breakpoint
ALTER TABLE `applications` ADD `template_key` text;