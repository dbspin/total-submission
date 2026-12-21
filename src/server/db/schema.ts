import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/* ------------------------------------------------------------------ */
/* Shared unions                                                       */
/* ------------------------------------------------------------------ */

export const SOURCE_KINDS = [
  "funder",
  "publisher",
  "residency",
  "festival",
  "market",
  "training",
  "job_board",
  "event_listing",
  "other",
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const DISCIPLINES = [
  "film",
  "tv",
  "documentary",
  "animation",
  "literature",
  "poetry",
  "fiction",
  "nonfiction",
  "theatre",
  "visual",
  "music",
  "radio",
  "multidisciplinary",
] as const;
export type Discipline = (typeof DISCIPLINES)[number];

export const OPPORTUNITY_KINDS = [
  "scheme",
  "open_call",
  "residency",
  "publication",
  "festival",
  "commission",
  "training",
  "other",
] as const;
export type OpportunityKind = (typeof OPPORTUNITY_KINDS)[number];

export const OPPORTUNITY_STATUSES = [
  "open",
  "rolling",
  "closed",
  "unknown",
] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export const PROJECT_FORMATS = [
  "feature",
  "short",
  "documentary",
  "tv_drama",
  "tv_unscripted",
  "animation",
  "tv_series",
  "web_series",
  "comedy",
  "novel",
  "short_stories",
  "poetry_collection",
  "nonfiction_book",
  "play",
  "screenplay",
  "radio",
  "poem",
  "experimental",
  "painting",
  "drawing_print",
  "sculpture",
  "photography",
  "installation",
  "moving_image",
  "mixed_media",
  "other",
] as const;
export type ProjectFormat = (typeof PROJECT_FORMATS)[number];

export const PROJECT_STAGES = [
  "idea",
  "development",
  "drafting",
  "draft_complete",
  "revisions",
  "financing",
  "production",
  "post",
  "final_delivery",
  "submitted",
  "published",
  "dormant",
] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const APPLICATION_STATUSES = [
  "draft",
  "gathering_docs",
  "ready",
  "submitted",
  "under_review",
  "awarded",
  "rejected",
  "withdrawn",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const REQUIREMENT_KINDS = [
  "form_field",
  "document",
  "signature",
  "fee",
  "reference",
  "other",
] as const;
export type RequirementKind = (typeof REQUIREMENT_KINDS)[number];

export const REQUIREMENT_STATUSES = [
  "pending",
  "in_progress",
  "done",
  "not_applicable",
] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];

export const NOTIFICATION_KINDS = [
  "deadline_soon",
  "new_opportunity",
  "new_job",
  "sync_conflict",
  "scrape_error",
  "info",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

export const JOB_COUNTRIES = ["IE", "GB", "DE", "GE", "REMOTE", "OTHER"] as const;
/** GE is Georgia (the country, Tbilisi/Batumi), never the US state. */
/** Built-in codes are in JOB_COUNTRIES; any two-letter code from My places is also valid. */
export type JobCountry = string;

export const JOB_CONTRACT_TYPES = [
  "permanent",
  "contract",
  "freelance",
  "temporary",
  "part_time",
  "internship",
  "unknown",
] as const;
export type JobContractType = (typeof JOB_CONTRACT_TYPES)[number];

export const JOB_SENIORITIES = ["junior", "mid", "senior", "lead", "unknown"] as const;
export type JobSeniority = (typeof JOB_SENIORITIES)[number];

const now = sql`(unixepoch() * 1000)`;

/* ------------------------------------------------------------------ */
/* Research                                                            */
/* ------------------------------------------------------------------ */

export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind").$type<SourceKind>().notNull().default("funder"),
    disciplines: text("disciplines", { mode: "json" })
      .$type<Discipline[]>()
      .notNull()
      .default([]),
    country: text("country").notNull().default("IE"),
    url: text("url").notNull(),
    description: text("description"),
    /** Key of the scraper adapter in src/server/scrapers/registry.ts. Null = manual only. */
    adapterKey: text("adapter_key"),
    /** Page the adapter should read (may differ from the human-facing url). */
    listUrl: text("list_url"),
    /** adapter-specific settings, e.g. region or art-form filters for a job board */
    configJson: text("config_json", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    checkCron: text("check_cron").notNull().default("0 6 * * *"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }),
    lastStatus: text("last_status").$type<"ok" | "error" | "never">().default("never"),
    lastError: text("last_error"),
    etag: text("etag"),
    lastModified: text("last_modified"),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("sources_kind_idx").on(t.kind), index("sources_enabled_idx").on(t.enabled)],
);

export const opportunities = sqliteTable(
  "opportunities",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind").$type<OpportunityKind>().notNull().default("scheme"),
    disciplines: text("disciplines", { mode: "json" })
      .$type<Discipline[]>()
      .notNull()
      .default([]),
    summary: text("summary"),
    descriptionMd: text("description_md"),
    amountMin: integer("amount_min"),
    amountMax: integer("amount_max"),
    currency: text("currency").notNull().default("EUR"),
    eligibilityMd: text("eligibility_md"),
    url: text("url"),
    status: text("status").$type<OpportunityStatus>().notNull().default("unknown"),
    opensAt: integer("opens_at", { mode: "timestamp_ms" }),
    closesAt: integer("closes_at", { mode: "timestamp_ms" }),
    deadlineTimezone: text("deadline_timezone").notNull().default("Europe/Dublin"),
    /** Free-text qualifier such as "5pm" or "noon, decisions by March". */
    deadlineNote: text("deadline_note"),
    /** 1 = parsed confidently, <1 = needs a human check. */
    confidence: real("confidence").notNull().default(1),
    contentHash: text("content_hash"),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    index("opportunities_source_idx").on(t.sourceId),
    index("opportunities_closes_idx").on(t.closesAt),
    index("opportunities_status_idx").on(t.status),
  ],
);

export const researchNotes = sqliteTable(
  "research_notes",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    opportunityId: text("opportunity_id").references(() => opportunities.id, {
      onDelete: "set null",
    }),
    jobId: text("job_id").references(() => jobs.id, { onDelete: "set null" }),
    projectId: text("project_id"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("research_notes_opportunity_idx").on(t.opportunityId)],
);

export const scrapeRuns = sqliteTable(
  "scrape_runs",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    status: text("status").$type<"ok" | "error" | "skipped">().notNull(),
    found: integer("found").notNull().default(0),
    created: integer("created").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    error: text("error"),
    durationMs: integer("duration_ms").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull().default(now),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("scrape_runs_source_idx").on(t.sourceId, t.startedAt)],
);

export const rawSnapshots = sqliteTable(
  "raw_snapshots",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    contentHash: text("content_hash").notNull(),
    storagePath: text("storage_path"),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("raw_snapshots_source_idx").on(t.sourceId, t.fetchedAt)],
);

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    /** The board's own identifier, where one exists. */
    externalId: text("external_id"),
    /** normalised employer + title + country — used to collapse duplicates across boards */
    fingerprint: text("fingerprint").notNull(),
    title: text("title").notNull(),
    employer: text("employer"),
    url: text("url").notNull(),
    country: text("country").$type<JobCountry>().notNull().default("OTHER"),
    region: text("region"),
    city: text("city"),
    remote: integer("remote", { mode: "boolean" }).notNull().default(false),
    salaryText: text("salary_text"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    currency: text("currency").notNull().default("EUR"),
    contractType: text("contract_type").$type<JobContractType>().notNull().default("unknown"),
    seniority: text("seniority").$type<JobSeniority>().notNull().default("unknown"),
    /** Matches a category key defined in job search settings. */
    categoryKey: text("category_key"),
    /** 'arts' boards carry a relevance prior; 'general' boards must earn their score. */
    boardFocus: text("board_focus").$type<"arts" | "general">().notNull().default("general"),
    postedAt: integer("posted_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    descriptionMd: text("description_md"),
    contentHash: text("content_hash"),
    /** 0–100, computed deterministically from settings keywords/locations. */
    matchScore: integer("match_score").notNull().default(0),
    matchReasons: text("match_reasons", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** Other boards carrying the same role, as [{sourceId, url}]. */
    alsoSeenOn: text("also_seen_on", { mode: "json" })
      .$type<Array<{ sourceId: string; url: string }>>()
      .notNull()
      .default([]),
    starred: integer("starred", { mode: "boolean" }).notNull().default(false),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull().default(now),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().default(now),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    uniqueIndex("jobs_source_url_idx").on(t.sourceId, t.url),
    index("jobs_fingerprint_idx").on(t.fingerprint),
    index("jobs_country_idx").on(t.country),
    index("jobs_posted_idx").on(t.postedAt),
    index("jobs_score_idx").on(t.matchScore),
  ],
);

/* ------------------------------------------------------------------ */
/* Events: things to do in Dublin and Berlin                           */
/* ------------------------------------------------------------------ */

export const EVENT_CITIES = ["dublin", "berlin"] as const;
/** `dublin` and `berlin` are built in; a place from My places uses its own id. */
export type EventCity = string;

export const EVENT_KINDS = [
  "film",
  "music",
  "theatre",
  "art",
  "words",
  "family",
  "festive",
  "other",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    externalId: text("external_id"),
    /** normalised title + city + start day, used to collapse the same event across listings */
    fingerprint: text("fingerprint").notNull(),
    city: text("city").$type<EventCity>().notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    venue: text("venue"),
    summary: text("summary"),
    kind: text("kind").$type<EventKind>().notNull().default("other"),
    /** The listing's own category label, verbatim. */
    categoryText: text("category_text"),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }),
    /** True when the listing gives a date but no time. */
    allDay: integer("all_day", { mode: "boolean" }).notNull().default(false),
    /** Verbatim date text from the listing, shown when parsing was unsure. */
    dateText: text("date_text"),
    priceText: text("price_text"),
    free: integer("free", { mode: "boolean" }).notNull().default(false),
    /** Lowest ticket price found, in euro. Null when the listing gives none. */
    priceMin: real("price_min"),
    /** 0–100: fine art, underground, free and cheap score high. See events/score.ts. */
    score: integer("score").notNull().default(0),
    scoreReasons: text("score_reasons", { mode: "json" }).$type<string[]>().notNull().default([]),
    imageUrl: text("image_url"),
    alsoSeenOn: text("also_seen_on", { mode: "json" })
      .$type<Array<{ sourceId: string; url: string }>>()
      .notNull()
      .default([]),
    starred: integer("starred", { mode: "boolean" }).notNull().default(false),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    /** "Not for me": hidden from the lists on this computer, restorable. Listing runs never touch it. */
    dismissed: integer("dismissed", { mode: "boolean" }).notNull().default(false),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull().default(now),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().default(now),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    uniqueIndex("events_source_url_idx").on(t.sourceId, t.url),
    index("events_fingerprint_idx").on(t.fingerprint),
    index("events_city_starts_idx").on(t.city, t.startsAt),
  ],
);

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    format: text("format").$type<ProjectFormat>().notNull().default("feature"),
    disciplines: text("disciplines", { mode: "json" })
      .$type<Discipline[]>()
      .notNull()
      .default([]),
    logline: text("logline"),
    synopsisMd: text("synopsis_md"),
    stage: text("stage").$type<ProjectStage>().notNull().default("idea"),
    status: text("status")
      .$type<"active" | "paused" | "archived">()
      .notNull()
      .default("active"),
    targetDate: integer("target_date", { mode: "timestamp_ms" }),
    budgetTarget: integer("budget_target"),
    currency: text("currency").notNull().default("EUR"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** Credits for a film: one role and one name per entry, in the order the person keeps them. */
    castCrew: text("cast_crew", { mode: "json" })
      .$type<Array<{ role: string; name: string }>>()
      .notNull()
      .default([]),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("projects_status_idx").on(t.status), index("projects_stage_idx").on(t.stage)],
);

/* ------------------------------------------------------------------ */
/* Writing submissions                                                 */
/* ------------------------------------------------------------------ */

export const SUBMISSION_KINDS = [
  "publication",
  "competition",
  "funding",
  "festival",
  "agent",
  "broadcaster",
  "other",
] as const;
export type SubmissionKind = (typeof SUBMISSION_KINDS)[number];

export const SUBMISSION_STATUSES = [
  "sent",
  "accepted",
  "rejected",
  "withdrawn",
  "no_response",
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

/**
 * One project sent to one outlet, as many times as the writer likes.
 *
 * This deliberately is *not* `applications`: a funding round is one row per round
 * with a checklist and a snapshot, whereas writing submissions repeat — the same
 * story goes to twenty magazines, a novel to successive agents, a film to a dozen
 * festivals. A project may hold any number of these rows; nothing is unique per
 * project. A formal funding round still belongs in `applications`.
 */
export const projectSubmissions = sqliteTable(
  "project_submissions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    outlet: text("outlet").notNull(),
    kind: text("kind").$type<SubmissionKind>().notNull().default("publication"),
    status: text("status").$type<SubmissionStatus>().notNull().default("sent"),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }),
    /** Entry fee in cents; null when unknown or free. */
    feeCents: integer("fee_cents"),
    response: text("response"),
    url: text("url"),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    index("project_submissions_project_idx").on(t.projectId),
    index("project_submissions_status_idx").on(t.status),
  ],
);

export const files = sqliteTable(
  "files",
  {
    id: text("id").primaryKey(),
    ownerType: text("owner_type")
      .$type<"project" | "application" | "opportunity" | "note" | "bank">()
      .notNull(),
    ownerId: text("owner_id").notNull(),
    kind: text("kind")
      .$type<"script" | "treatment" | "budget" | "letter" | "proof" | "image" | "link" | "cv" | "other">()
      .notNull()
      .default("other"),
    title: text("title").notNull(),
    mime: text("mime"),
    sizeBytes: integer("size_bytes"),
    sha256: text("sha256"),
    storagePath: text("storage_path"),
    googleDocId: text("google_doc_id"),
    googleRevisionId: text("google_revision_id"),
    url: text("url"),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("files_owner_idx").on(t.ownerType, t.ownerId)],
);

export const projectLinks = sqliteTable(
  "project_links",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    opportunityId: text("opportunity_id")
      .notNull()
      .references(() => opportunities.id, { onDelete: "cascade" }),
    fitScore: integer("fit_score"),
    rationale: text("rationale"),
    dismissed: integer("dismissed", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [uniqueIndex("project_links_unique_idx").on(t.projectId, t.opportunityId)],
);

/* ------------------------------------------------------------------ */
/* Apply                                                               */
/* ------------------------------------------------------------------ */

export const applications = sqliteTable(
  "applications",
  {
    id: text("id").primaryKey(),
    opportunityId: text("opportunity_id").references(() => opportunities.id, {
      onDelete: "set null",
    }),
    jobId: text("job_id").references(() => jobs.id, { onDelete: "set null" }),
    /** 'funding' or 'job'. Stored explicitly so it survives either link vanishing. */
    subjectKind: text("subject_kind").$type<"funding" | "job">().notNull().default("funding"),
    /** Funder or employer, snapshotted at creation. */
    organisation: text("organisation"),
    /** The scheme or advert page, snapshotted at creation. */
    sourceUrl: text("source_url"),
    /** Which requirement template produced the checklist. */
    templateKey: text("template_key"),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    status: text("status").$type<ApplicationStatus>().notNull().default("draft"),
    amountRequested: integer("amount_requested"),
    currency: text("currency").notNull().default("EUR"),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    decisionAt: integer("decision_at", { mode: "timestamp_ms" }),
    amountAwarded: integer("amount_awarded"),
    referenceNo: text("reference_no"),
    outcomeNotes: text("outcome_notes"),
    nextActionAt: integer("next_action_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    index("applications_status_idx").on(t.status),
    index("applications_project_idx").on(t.projectId),
  ],
);

export const applicationRequirements = sqliteTable(
  "application_requirements",
  {
    id: text("id").primaryKey(),
    applicationId: text("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: text("kind").$type<RequirementKind>().notNull().default("document"),
    status: text("status").$type<RequirementStatus>().notNull().default("pending"),
    wordLimit: integer("word_limit"),
    charLimit: integer("char_limit"),
    dueAt: integer("due_at", { mode: "timestamp_ms" }),
    fileId: text("file_id").references(() => files.id, { onDelete: "set null" }),
    answerMarkdown: text("answer_markdown"),
    notes: text("notes"),
    position: integer("position").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    /** Kept current by a trigger (sync needs it); 0 on rows older than the column. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(sql`0`),
  },
  (t) => [index("app_req_application_idx").on(t.applicationId, t.position)],
);

export const answerBank = sqliteTable(
  "answer_bank",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    variant: text("variant")
      .$type<
        | "bio"
        | "synopsis"
        | "statement"
        | "project_description"
        | "cover_letter"
        | "cv_profile"
        | "other"
      >()
      .notNull()
      .default("other"),
    wordLimit: integer("word_limit"),
    language: text("language").$type<"en" | "ga">().notNull().default("en"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [uniqueIndex("answer_bank_key_idx").on(t.key, t.language)],
);

export const submissionSnapshots = sqliteTable(
  "submission_snapshots",
  {
    id: text("id").primaryKey(),
    applicationId: text("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull().default(now),
    manifestJson: text("manifest_json").notNull(),
    packSha256: text("pack_sha256").notNull(),
    notes: text("notes"),
  },
  (t) => [index("submission_snapshots_app_idx").on(t.applicationId)],
);

/* ------------------------------------------------------------------ */
/* Requirement templates                                               */
/* ------------------------------------------------------------------ */

export const requirementTemplates = sqliteTable(
  "requirement_templates",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    subjectKind: text("subject_kind").$type<"funding" | "job" | "any">().notNull().default("any"),
    description: text("description"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [uniqueIndex("requirement_templates_key_idx").on(t.key)],
);

export const requirementTemplateItems = sqliteTable(
  "requirement_template_items",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id")
      .notNull()
      .references(() => requirementTemplates.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: text("kind").$type<RequirementKind>().notNull().default("document"),
    wordLimit: integer("word_limit"),
    charLimit: integer("char_limit"),
    notes: text("notes"),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("requirement_template_items_template_idx").on(t.templateId, t.position)],
);

/* ------------------------------------------------------------------ */
/* Integrations & system                                               */
/* ------------------------------------------------------------------ */

export const googleAccounts = sqliteTable("google_accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  /** AES-GCM ciphertext — the key itself lives in the macOS Keychain. */
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  scopes: text("scopes", { mode: "json" }).$type<string[]>().notNull().default([]),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
});

export const docSync = sqliteTable(
  "doc_sync",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    googleDocId: text("google_doc_id").notNull(),
    direction: text("direction").$type<"pull" | "push" | "two_way">().notNull().default("pull"),
    lastRevisionId: text("last_revision_id"),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
    conflictState: text("conflict_state")
      .$type<"none" | "remote_changed" | "local_changed">()
      .notNull()
      .default("none"),
  },
  (t) => [uniqueIndex("doc_sync_file_idx").on(t.fileId)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    kind: text("kind").$type<NotificationKind>().notNull().default("info"),
    title: text("title").notNull(),
    body: text("body"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    url: text("url"),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    deliveredAt: integer("delivered_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("notifications_created_idx").on(t.createdAt)],
);

/** Every AI call lands here — powers the spend dashboard and the hard cap. */
export const llmRuns = sqliteTable(
  "llm_runs",
  {
    id: text("id").primaryKey(),
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    cacheHit: integer("cache_hit", { mode: "boolean" }).notNull().default(false),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("llm_runs_created_idx").on(t.createdAt, t.feature)],
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
});

/** Records the last successful run per scheduled job so sleep/wake can catch up. */
export const jobState = sqliteTable("job_state", {
  name: text("name").primaryKey(),
  lastRunAt: integer("last_run_at", { mode: "timestamp_ms" }),
  lastStatus: text("last_status"),
  lastError: text("last_error"),
});

/* ------------------------------------------------------------------ */
/* Focus mode                                                          */
/* ------------------------------------------------------------------ */

export const FOCUS_SUBJECT_TYPES = ["opportunity", "application", "source", "job", "event"] as const;
export type FocusSubjectType = (typeof FOCUS_SUBJECT_TYPES)[number];

export const FOCUS_ACTIONS = ["done", "snoozed", "dismissed"] as const;
export type FocusAction = (typeof FOCUS_ACTIONS)[number];

/**
 * What happened to each suggestion in Focus mode: a step done, a "not now"
 * (hidden until `until`), or a "not for me". The latest snooze or dismissal
 * of a subject decides whether it is suggested; `done` rows only feed the
 * "moved today" count and never hide anything.
 */
export const focusLog = sqliteTable(
  "focus_log",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").$type<FocusSubjectType>().notNull(),
    subjectId: text("subject_id").notNull(),
    action: text("action").$type<FocusAction>().notNull(),
    /** For snoozes: suggest again from this moment. Null for a lasting dismissal. */
    until: integer("until", { mode: "timestamp_ms" }),
    label: text("label"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [
    index("focus_log_subject_idx").on(t.subjectType, t.subjectId),
    index("focus_log_created_idx").on(t.createdAt),
  ],
);

/* ------------------------------------------------------------------ */
/* To do                                                               */
/* ------------------------------------------------------------------ */

export const TODO_KINDS = ["task", "note"] as const;
export type TodoKind = (typeof TODO_KINDS)[number];

/**
 * The To do tab: small tasks with an optional reminder time, and free notes.
 * A reminder that falls due becomes an ordinary notification (see notify.ts),
 * once: `remindedAt` records it. Nothing is deleted behind the person's back;
 * `archived` hides a finished one and the page offers Restore.
 */
export const todoItems = sqliteTable(
  "todo_items",
  {
    id: text("id").primaryKey(),
    kind: text("kind").$type<TodoKind>().notNull().default("task"),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** When to raise a notification. Null: no reminder. */
    remindAt: integer("remind_at", { mode: "timestamp_ms" }),
    remindedAt: integer("reminded_at", { mode: "timestamp_ms" }),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("todo_items_remind_idx").on(t.remindAt)],
);
export type TodoItem = typeof todoItems.$inferSelect;

/* ------------------------------------------------------------------ */
/* Sync between computers                                              */
/* ------------------------------------------------------------------ */

/**
 * Rows deleted from a synced table, so the deletion can reach the other
 * computers. Written by triggers (see `src/server/sync/triggers.ts`), never by
 * hand, which also catches cascade deletes.
 */
export const syncTombstones = sqliteTable(
  "sync_tombstones",
  {
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [uniqueIndex("sync_tombstones_row_idx").on(t.tableName, t.rowId)],
);

/**
 * Another computer's id for a row this computer already had under its own id —
 * e.g. the same project imported separately on two Macs. Lets later edits from
 * that computer land on the right local row instead of creating a duplicate.
 */
export const syncAliases = sqliteTable(
  "sync_aliases",
  {
    tableName: text("table_name").notNull(),
    remoteId: text("remote_id").notNull(),
    localId: text("local_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [uniqueIndex("sync_aliases_remote_idx").on(t.tableName, t.remoteId)],
);

/**
 * A project shared with another person through its own folder. One row per
 * project on this computer; `id` is the same on every member's computer (it is
 * written into the folder's space.json). The live database is never in the folder.
 */
export const sharedSpaces = sqliteTable(
  "shared_spaces",
  {
    id: text("id").primaryKey(),
    /** "project" or "application". */
    kind: text("kind").notNull().default("project"),
    /** The project's or the application's id. */
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    folder: text("folder").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    lastSyncAt: integer("last_sync_at", { mode: "timestamp_ms" }),
    lastMessage: text("last_message"),
  },
  (t) => [uniqueIndex("shared_spaces_project_idx").on(t.projectId)],
);

/**
 * The edit time of each shared row at the last sync. A change since then, on
 * both sides, is a clash. Rows stay here after deletion so the deletion can
 * still be passed on.
 */
export const sharedBase = sqliteTable(
  "shared_base",
  {
    spaceId: text("space_id").notNull(),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    updatedAt: integer("updated_at").notNull().default(0),
  },
  (t) => [uniqueIndex("shared_base_row_idx").on(t.spaceId, t.tableName, t.rowId)],
);

/** Same row edited on two computers between syncs: held here until someone chooses. */
export const sharedConflicts = sqliteTable(
  "shared_conflicts",
  {
    id: text("id").primaryKey(),
    spaceId: text("space_id").notNull(),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    label: text("label").notNull(),
    localJson: text("local_json").notNull(),
    remoteJson: text("remote_json").notNull(),
    remoteMember: text("remote_member").notNull(),
    remoteUpdatedAt: integer("remote_updated_at").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(now),
    /** Set when someone chose; also the edit time written to the row, so the others follow it. */
    resolvedAt: integer("resolved_at"),
    choice: text("choice"),
  },
  (t) => [uniqueIndex("shared_conflicts_row_idx").on(t.spaceId, t.tableName, t.rowId)],
);

/**
 * What changed in a shared project or application, as this computer saw it:
 * who, when, which fields, and the values before and after (so a change can be
 * put back). Kept locally; each person's copy is built from their own syncs.
 */
export const activityLog = sqliteTable(
  "activity_log",
  {
    id: text("id").primaryKey(),
    spaceId: text("space_id").notNull(),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    /** The item's own name (a checklist label, an outlet, a title). */
    label: text("label").notNull(),
    /** What it belongs to (the application's or project's title). */
    context: text("context"),
    /** added · edited · deleted · resolved · restored · started · joined */
    action: text("action").notNull(),
    member: text("member").notNull(),
    mine: integer("mine", { mode: "boolean" }).notNull().default(false),
    at: integer("at").notNull(),
    fields: text("fields").notNull().default("[]"),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    note: text("note"),
    restoredAt: integer("restored_at"),
  },
  (t) => [index("activity_log_at_idx").on(t.at), index("activity_log_space_idx").on(t.spaceId)],
);

/** What each shared row looked like the last time it was logged, to see what changed since. */
export const sharedLogged = sqliteTable(
  "shared_logged",
  {
    spaceId: text("space_id").notNull(),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    content: text("content").notNull(),
  },
  (t) => [uniqueIndex("shared_logged_row_idx").on(t.spaceId, t.tableName, t.rowId)],
);

/* ------------------------------------------------------------------ */
/* Inferred types                                                      */
/* ------------------------------------------------------------------ */

export type Source = typeof sources.$inferSelect;
export type NewSource = typeof sources.$inferInsert;
export type Opportunity = typeof opportunities.$inferSelect;
export type NewOpportunity = typeof opportunities.$inferInsert;
export type ResearchNote = typeof researchNotes.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type FileRecord = typeof files.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type NewApplication = typeof applications.$inferInsert;
export type Requirement = typeof applicationRequirements.$inferSelect;
export type AnswerBankEntry = typeof answerBank.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type ScrapeRun = typeof scrapeRuns.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;
export type EventRow = typeof events.$inferSelect;
export type FocusLogEntry = typeof focusLog.$inferSelect;
