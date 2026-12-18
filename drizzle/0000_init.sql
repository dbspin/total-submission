CREATE TABLE `answer_bank` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`body_md` text DEFAULT '' NOT NULL,
	`variant` text DEFAULT 'other' NOT NULL,
	`word_limit` integer,
	`language` text DEFAULT 'en' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `answer_bank_key_idx` ON `answer_bank` (`key`,`language`);--> statement-breakpoint
CREATE TABLE `application_requirements` (
	`id` text PRIMARY KEY NOT NULL,
	`application_id` text NOT NULL,
	`label` text NOT NULL,
	`kind` text DEFAULT 'document' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`word_limit` integer,
	`char_limit` integer,
	`due_at` integer,
	`file_id` text,
	`answer_markdown` text,
	`notes` text,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `app_req_application_idx` ON `application_requirements` (`application_id`,`position`);--> statement-breakpoint
CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text,
	`project_id` text,
	`title` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`amount_requested` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`submitted_at` integer,
	`decision_at` integer,
	`amount_awarded` integer,
	`reference_no` text,
	`outcome_notes` text,
	`next_action_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `applications_status_idx` ON `applications` (`status`);--> statement-breakpoint
CREATE INDEX `applications_project_idx` ON `applications` (`project_id`);--> statement-breakpoint
CREATE TABLE `doc_sync` (
	`id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`google_doc_id` text NOT NULL,
	`direction` text DEFAULT 'pull' NOT NULL,
	`last_revision_id` text,
	`last_synced_at` integer,
	`conflict_state` text DEFAULT 'none' NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `doc_sync_file_idx` ON `doc_sync` (`file_id`);--> statement-breakpoint
CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_type` text NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text DEFAULT 'other' NOT NULL,
	`title` text NOT NULL,
	`mime` text,
	`size_bytes` integer,
	`sha256` text,
	`storage_path` text,
	`google_doc_id` text,
	`google_revision_id` text,
	`url` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `files_owner_idx` ON `files` (`owner_type`,`owner_id`);--> statement-breakpoint
CREATE TABLE `google_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`refresh_token_enc` text NOT NULL,
	`scopes` text DEFAULT '[]' NOT NULL,
	`expires_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `job_state` (
	`name` text PRIMARY KEY NOT NULL,
	`last_run_at` integer,
	`last_status` text,
	`last_error` text
);
--> statement-breakpoint
CREATE TABLE `llm_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`feature` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`cache_hit` integer DEFAULT false NOT NULL,
	`error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `llm_runs_created_idx` ON `llm_runs` (`created_at`,`feature`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'info' NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`entity_type` text,
	`entity_id` text,
	`url` text,
	`read_at` integer,
	`delivered_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notifications_created_idx` ON `notifications` (`created_at`);--> statement-breakpoint
CREATE TABLE `opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text,
	`title` text NOT NULL,
	`kind` text DEFAULT 'scheme' NOT NULL,
	`disciplines` text DEFAULT '[]' NOT NULL,
	`summary` text,
	`description_md` text,
	`amount_min` integer,
	`amount_max` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`eligibility_md` text,
	`url` text,
	`status` text DEFAULT 'unknown' NOT NULL,
	`opens_at` integer,
	`closes_at` integer,
	`deadline_timezone` text DEFAULT 'Europe/Dublin' NOT NULL,
	`deadline_note` text,
	`confidence` real DEFAULT 1 NOT NULL,
	`content_hash` text,
	`first_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `opportunities_source_idx` ON `opportunities` (`source_id`);--> statement-breakpoint
CREATE INDEX `opportunities_closes_idx` ON `opportunities` (`closes_at`);--> statement-breakpoint
CREATE INDEX `opportunities_status_idx` ON `opportunities` (`status`);--> statement-breakpoint
CREATE TABLE `project_links` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`opportunity_id` text NOT NULL,
	`fit_score` integer,
	`rationale` text,
	`dismissed` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_links_unique_idx` ON `project_links` (`project_id`,`opportunity_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`format` text DEFAULT 'feature' NOT NULL,
	`disciplines` text DEFAULT '[]' NOT NULL,
	`logline` text,
	`synopsis_md` text,
	`stage` text DEFAULT 'idea' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`target_date` integer,
	`budget_target` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `projects_status_idx` ON `projects` (`status`);--> statement-breakpoint
CREATE INDEX `projects_stage_idx` ON `projects` (`stage`);--> statement-breakpoint
CREATE TABLE `raw_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text,
	`url` text NOT NULL,
	`content_hash` text NOT NULL,
	`storage_path` text,
	`fetched_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `raw_snapshots_source_idx` ON `raw_snapshots` (`source_id`,`fetched_at`);--> statement-breakpoint
CREATE TABLE `research_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body_md` text DEFAULT '' NOT NULL,
	`opportunity_id` text,
	`project_id` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `research_notes_opportunity_idx` ON `research_notes` (`opportunity_id`);--> statement-breakpoint
CREATE TABLE `scrape_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text,
	`status` text NOT NULL,
	`found` integer DEFAULT 0 NOT NULL,
	`created` integer DEFAULT 0 NOT NULL,
	`updated` integer DEFAULT 0 NOT NULL,
	`error` text,
	`duration_ms` integer DEFAULT 0 NOT NULL,
	`started_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `scrape_runs_source_idx` ON `scrape_runs` (`source_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'funder' NOT NULL,
	`disciplines` text DEFAULT '[]' NOT NULL,
	`country` text DEFAULT 'IE' NOT NULL,
	`url` text NOT NULL,
	`description` text,
	`adapter_key` text,
	`list_url` text,
	`check_cron` text DEFAULT '0 6 * * *' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`last_checked_at` integer,
	`last_status` text DEFAULT 'never',
	`last_error` text,
	`etag` text,
	`last_modified` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sources_kind_idx` ON `sources` (`kind`);--> statement-breakpoint
CREATE INDEX `sources_enabled_idx` ON `sources` (`enabled`);--> statement-breakpoint
CREATE TABLE `submission_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`application_id` text NOT NULL,
	`taken_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`manifest_json` text NOT NULL,
	`pack_sha256` text NOT NULL,
	`notes` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `submission_snapshots_app_idx` ON `submission_snapshots` (`application_id`);