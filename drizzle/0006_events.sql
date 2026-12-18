CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text,
	`external_id` text,
	`fingerprint` text NOT NULL,
	`city` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`venue` text,
	`summary` text,
	`kind` text DEFAULT 'other' NOT NULL,
	`category_text` text,
	`starts_at` integer,
	`ends_at` integer,
	`all_day` integer DEFAULT false NOT NULL,
	`date_text` text,
	`price_text` text,
	`free` integer DEFAULT false NOT NULL,
	`price_min` real,
	`score` integer DEFAULT 0 NOT NULL,
	`score_reasons` text DEFAULT '[]' NOT NULL,
	`image_url` text,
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
CREATE UNIQUE INDEX `events_source_url_idx` ON `events` (`source_id`,`url`);--> statement-breakpoint
CREATE INDEX `events_fingerprint_idx` ON `events` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `events_city_starts_idx` ON `events` (`city`,`starts_at`);