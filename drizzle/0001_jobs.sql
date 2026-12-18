CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text,
	`external_id` text,
	`fingerprint` text NOT NULL,
	`title` text NOT NULL,
	`employer` text,
	`url` text NOT NULL,
	`country` text DEFAULT 'OTHER' NOT NULL,
	`region` text,
	`city` text,
	`remote` integer DEFAULT false NOT NULL,
	`salary_text` text,
	`salary_min` integer,
	`salary_max` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`contract_type` text DEFAULT 'unknown' NOT NULL,
	`seniority` text DEFAULT 'unknown' NOT NULL,
	`category_key` text,
	`posted_at` integer,
	`expires_at` integer,
	`description_md` text,
	`content_hash` text,
	`match_score` integer DEFAULT 0 NOT NULL,
	`match_reasons` text DEFAULT '[]' NOT NULL,
	`also_seen_on` text DEFAULT '[]' NOT NULL,
	`starred` integer DEFAULT false NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`first_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_source_url_idx` ON `jobs` (`source_id`,`url`);--> statement-breakpoint
CREATE INDEX `jobs_fingerprint_idx` ON `jobs` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `jobs_country_idx` ON `jobs` (`country`);--> statement-breakpoint
CREATE INDEX `jobs_posted_idx` ON `jobs` (`posted_at`);--> statement-breakpoint
CREATE INDEX `jobs_score_idx` ON `jobs` (`match_score`);--> statement-breakpoint
ALTER TABLE `research_notes` ADD `job_id` text REFERENCES jobs(id);--> statement-breakpoint
ALTER TABLE `sources` ADD `config_json` text DEFAULT '{}' NOT NULL;