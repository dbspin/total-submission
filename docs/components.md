# Components, state and contracts

> Companion to [architecture.md](./architecture.md). Answers "what owns this, what does it read, what
> does it write". For recipes see [developer_guide.md](./developer_guide.md).

Three layers, strictly one-way: **routes → server modules → database**. Components never touch the
database; server modules never render.

## 1. Routes (`src/app`)

All pages are server components and `force-dynamic` (they show live state). Mutations arrive as
`<form action={...}>` from `@/server/actions`.

| Route | Reads | Writes | Notes |
| --- | --- | --- | --- |
| `/` | — | — | `redirect("/focus")`; Focus is the home page |
| `/focus` | `focusQueue`, `focusKinds`, `movedToday` | `focusStartAction`, `focusCompleteStepAction`, `focusMarkSentAction`, `focusSnoozeAction`, `focusDismissAction`, `focusAddDeadlineAction`, `saveFocusSettingsAction` | one suggestion at a time with its next step, a sprint timer, "not now" and "not for me"; `?item=` pins a suggestion, `?after=` shows the next one, `?sent=1` confirms a send |
| `/research` | `listOpportunities`, `deadlineBuckets`, `listSources`, `sourceHealth`, `countBinnedOpportunities` | `refreshSourcesAction`, `captureUrlAction`, `addNoteAction`, `binOpportunityAction`, `unbinOpportunityAction` | deadlines, radar, `?binned=1` view, manual add form |
| `/research/opportunities/[id]` | `getOpportunity`, `notesForOpportunity`, `linkedOpportunities` | `addNoteAction`, `deleteNoteAction`, link actions | detail + notes + linked projects |
| `/projects` | `projectOverview`, `listProjects`, `projectMarks` | `createProjectAction` | overview table above the cards |
| `/projects/[id]` | `getProject`, `suggestOpportunitiesForProject`, `linkedOpportunities`, `submissionsForProject`, `submissionStats` | `updateProjectAction`, `uploadFileAction`, `deleteFileAction`, `linkOpportunityAction`, `unlinkOpportunityAction`, `addSubmissionAction`, `deleteSubmissionAction` | file panel, versions, repeated submissions |
| `/jobs` | `listJobs` (score-gated), `jobCountryFacets`, `jobCityCounts`, `jobStats` | `refreshJobsAction`, `toggleJobStarAction` | place chips, category chips, "Every posting" |
| `/jobs/[id]` | `getJob`, `notesForJob`, `applicationForJob` | `addJobNoteAction`, `deleteJobNoteAction`, `toggleJobStarAction`, `startApplicationFromJobAction` | advert, score reasons, apply button |
| `/apply` | `listApplications`, `applicationStatusCounts`, `applicationAnalytics` | `setApplicationStatusAction` | five columns: Draft · Gathering docs · Ready · Submitted · Decided |
| `/apply/[id]` | `getApplication` (application, requirements, snapshots, subject) | `updateRequirementAction`, `addRequirementAction`, `deleteRequirementAction`, `takeSnapshotAction` | checklist, files, pack download |
| `/apply/answers` | `listAnswers`, `listFiles("bank")` | `saveAnswerAction`, `deleteAnswerAction`, `uploadFileAction`, `deleteFileAction` | answer bank + insert, plus a Documents shelf (CVs) |
| `/activity` | `listPipeline`, `listSharedSummaries`, `recentActivity`, `seenAt` | `markActivitySeenAction`, `restoreChangeAction`, `syncSharedAllAction`, `saveActivityNameAction` | Filter chips (everything · preparing · submitted · decided · shared); applications and project submissions in one list; Shared with others; Changes feed with New highlight and Restore |
| `/events` | `listEvents`, `eventCityCounts`, `eventListingHealth`, `loadEventPrefs` | `refreshEventsAction`, `toggleEventStarAction` | Picks / Every event, Dublin/Berlin chips, when chips (today · weekend · 7 days · 30 days · everything), kind chips, free, starred; grouped by day with an "on now" block for runs already under way; rows link out to the event's own page |
| `/notifications` | notification list | `markAllReadAction` | rows link internally, open in a new tab |
| `/settings` | settings map, `spendSummary`, `jobBoardHealth`, `jobStats`, `schedulerStatus`, `secretSource` | `saveJobSettingsAction`, `setAiSettingsAction`, `saveAiKeyAction`, `startBackupAction`, `saveBackupSettingsAction`, `startRestoreAction` | control panel |

### HTTP routes

| Route | Contract |
| --- | --- |
| `GET /api/calendar` | `text/calendar` ICS of open, unarchived, future deadlines. No auth, no cost |
| `GET /api/files/[id]` | file bytes + `content-disposition`; 404 when row or bytes are missing |
| `GET /api/applications/[id]/pack` | ZIP: `manifest.json`, `README.txt`, `files/<title>-v<n>.<ext>`, links |
| `GET /api/health` | JSON: db ok, counts, scheduler state, whether an AI key exists (never the key) |

## 2. Server modules (`src/server`)

### Read side

| Module | Owns | Used by |
| --- | --- | --- |
| `queries.ts` | every read query and its return types (`JobWithSource`, `DeadlineBuckets`, `ProjectOverviewRow`, `ApplicationDetail`) | pages, components |
| `search.ts` | FTS5 query building (`toMatchQuery`, `searchAll`), kind labels | search field, `searchJobs`, `searchOpportunities` |
| `settings.ts` | `getSettings`, `getSetting`, `setSetting`, `getNumberSetting` | everything |

`queries.ts` is the only place read SQL lives. A page that invents its own query becomes invisible to
the next change — add a function instead.

### Write side

| Module | Owns | Notes |
| --- | --- | --- |
| `actions/` | every server action (`"use server"`), one file per area; `index.ts` passes them on | validate `FormData` → call service → `revalidatePath` → maybe `redirect` |
| `applications/service.ts` | create from job/opportunity, snapshot, manifest, progress | enforces exactly-one-subject |
| `projects/service.ts` | projects, files (versioning), links, suggestions, **submissions** | bytes via `saveBytes`; `addSubmission` allows duplicates on purpose |
| `applications/answers.ts` | variants, languages, save/delete | bio, cv_profile, synopsis, statement, project_description, cover_letter, other |
| `applications/templates.ts` | requirement templates + seeding | five templates seeded |
| `opportunities/capture.ts` | URL → opportunity through one AI call | `captureModel()` labels it in the UI |
| `focus/service.ts` | Focus mode: candidate queue and scoring, snoozes, ticking a step, marking sent, filing a hand-found deadline | reads applications, opportunities and sources; writes `focus_log`; scoring is arithmetic so every suggestion lists its reasons |
| `notify.ts` | inbox row + macOS banner | `silent: true` suppresses the banner |

### Ingestion

| Module | Owns |
| --- | --- |
| `scrapers/http.ts` | conditional GET, per-host gap, retries, HTML/JSON transport |
| `scrapers/registry.ts` | `ADAPTERS`, `getAdapter`, `ADAPTER_KEYS` |
| `scrapers/screen-ireland.ts`, `scrapers/arts-council.ts` | funding parse logic |
| `scrapers/dates.ts` | loose date parsing ("closing 5pm, 12 December 2026") |
| `scrapers/run.ts` | fetch → parse → upsert → archive unseen → `scrape_runs` |
| `jobs/registry.ts` | `JOB_BOARD_ADAPTERS`, `getJobBoardAdapter` |
| `jobs/adapters/*` | six boards, each with `label`, `transport`, `defaultConfig`, optional `focus` |
| `jobs/normalise.ts` | cleaning, salary parse, contract/seniority inference, fingerprint |
| `jobs/relevance.ts` | language heuristic, arts gate (word-boundary Latin, stemmed Georgian) |
| `jobs/categories.ts` | vocabulary (en/de/ka), overrides resolution, term index |
| `jobs/match.ts` | `scoreJob`, `loadMatchConfig`, `rescoreAllJobs` |
| `jobs/run.ts` | board run, gates, dedupe, archive, `scrape_runs` |
| `jobs/maintenance.ts` | `archiveStaleJobs`, `sendJobDigest` |
| `jobs/deadline-sweep.ts` | `sweepDeadlines`, `sweepApplications` |
| `jobs/backup.ts` | nightly `VACUUM INTO` + 14-day prune |
| `backup/full.ts` | full backup and restore: `startBackup`, `startRestore`, `backupStatus`, `listBackups`; both run in the background |
| `jobs/scheduler.ts` | `JOBS`, `runJob`, `startScheduler`, `schedulerStatus` |
| `scrapers/robots.ts` | `robotsAllows(url)`: RFC 9309 robots.txt check, cached per host for a day; unreachable robots.txt blocks, a 404 allows |
| `events/registry.ts` | `EVENT_ADAPTERS`, `getEventAdapter` |
| `events/adapters/*` | `dublin_city_events`, `dublin_ie_whats_on`, `dublin_event_guide`, `berlin_de_events` (HTML), `ticketsolve` (XML feed), `ical` (any .ics) |
| `events/extract.ts` | shared parsers: schema.org JSON-LD events, iCalendar, and `extractCards` (listing cards found by link shape, not CSS class) |
| `events/dates.ts` | listing date ranges in English and German, resolved in the event's own city zone |
| `events/classify.ts` | `classifyEvent` (kind by whole-word match), `looksFree`, `fingerprintEvent`, `CITY_TIME_ZONES` |
| `events/score.ts` | `scoreEvent` (fine art / underground / price), `parsePrice`, `loadEventPrefs` |
| `events/run.ts` | robots → fetch pages → parse → upsert → twin merge → archive unseen (skipped when a run finds nothing) → `scrape_runs`; `archivePastEvents` |
| `llm/client.ts` | `resolveProvider`, `modelFor`, `callJson`, `recordRun`, `monthlySpend`, `spendSummary` |
| `secrets.ts` | keychain read/write/delete, masking, source detection |
| `db/*` | schema, paths, pragmas + triggers, FTS mirrors, seed |

## 3. React components (`src/components`)

Only three components are client-side; the rest are server components that receive plain props.

| Component | Type | Responsibility | State it owns |
| --- | --- | --- | --- |
| `app-shell.tsx` | server | header, tab bar, bell, search entry point | none |
| `nav-tabs.tsx` | client | tab highlight | derived from `usePathname()` |
| `help-panel.tsx` | client | ? key and help drawer; words in `help-content.ts` | open topic, from `usePathname()` |
| `tooltip-layer.tsx` | client | the one tooltip for every `data-tip` element | hovered/focused element |
| `search-field.tsx` | client | global search input + submit | typed text, pending |
| `answer-field.tsx` | client | answer editor with insert-from-bank | open/closed, selection |
| `research-actions.tsx` | client | refresh + calendar buttons with pending state | `useTransition` |
| `job-search-section.tsx` | server | Settings → job categories, locations, exclusions | none (form posts) |
| `ai-spend-section.tsx` | server | spend, cap, provider, per-provider keys | none (forms post) |
| `backup-section.tsx` | server | reads settings, status and archive list | none |
| `backup-panel.tsx` | client | Back up now, progress (polls `/api/backup`), folder/weekly/keep form (`folder`, `auto`, `keep`), restore with confirmation | `startBackupAction`, `saveBackupSettingsAction`, `startRestoreAction` |
| `file-panel.tsx` | server | upload/list/download/delete files | none |
| `focus-timer.tsx` | client | Focus sprint timer (5/15/25 min), survives a reload, shows in the tab title | end time in `localStorage` (`focus.timer`) |

Everything else (tables, cards, chips, checklists) lives inline in its page, which keeps a change to
one file. Prefer that over inventing a component for a single use.

Everything else (tables, cards, chips, checklists) lives inline in its page, which keeps a change to
one file. Prefer that over inventing a component for a single use.

Correction to the table above: **five** components are client-side (`nav-tabs`, `search-field`,
`answer-field`, `research-actions`, `focus-timer`). `research-actions` uses `useTransition`, not `useFormStatus`.

## 4. State models

### The one rule

**SQLite is the only source of truth.** There is no client cache, no global store, no optimistic copy.
A page reads the database on every request (`force-dynamic`) and a mutation revalidates it. If a UI
element needs to remember something across reloads, it goes in the URL or in `settings` — not in React
state.

| Kind of state | Where | Examples |
| --- | --- | --- |
| Domain data | SQLite tables | deadlines, jobs, applications, files |
| User preferences | `settings` (key/value text) | thresholds, vocabulary overrides, provider |
| Scheduler bookkeeping | `job_state` | `last_run_at`, `last_status`, `last_error` |
| View state | URL query string | `/jobs?country=DE&city=Berlin&all=1`, `/jobs?q=…`, `/research?binned=1` |
| Ephemeral UI | component state | search box text, open answer editor, pending spinner |
| Secrets | macOS keychain | API keys (never in the DB, never in the repo) |

URL-as-state is deliberate: filters are shareable, survive refresh, and let the server render the same
list a reload would produce. When adding a filter, add a query param and read it in `searchParams`.

### Settings keys (defaults live in `seed-data.ts`)

| Key | Default | Meaning |
| --- | --- | --- |
| `llm.enabled` | `true` | master switch for AI calls |
| `llm.provider` | `opencode` | `opencode`, `openrouter`, `anthropic` or `custom` |
| `llm.base_url_<provider>` | unset | per-provider address (not Anthropic) |
| `llm.model_extract`, `llm.model_draft` | `gpt-5.4-mini` | legacy shared ids, mirrored for older callers |
| `llm.model_opencode`, `llm.model_openrouter` | `gpt-5.4-mini`, `` | per-provider model id |
| `llm.base_url` | `` | optional endpoint override |
| `llm.monthly_cap_usd` | `2` | hard monthly ceiling; `0` blocks spending |
| `notifications.desktop` | `true` | macOS banners on/off |
| `deadline.reminder_days` | `30,14,7,3,1` | reminder thresholds |
| `events.enabled` | `true` | automatic Dublin/Berlin listing checks (12 h) |
| `events.hidden_kinds` | `family,festive` | kinds never shown on the Events tab |
| `events.min_score` | `40` | an event at or above this is a "pick" |
| `events.max_price` | `15` | euro; at or below counts as cheap |
| `events.extra_terms`, `events.mute_terms` | `` | comma-separated boost and sink words |
| `jobs.enabled` | `true` | automatic board checks |
| `jobs.locations` | `IE,GB,DE,GE` | countries kept |
| `jobs.include_remote` | `true` | keep remote roles |
| `jobs.min_score` | `40` | below this a posting is stored but not listed |
| `jobs.strong_match_score` | `85` | **seeded but never read** — intended for instant notification; only the digest is implemented |
| `jobs.digest` | `daily` | `daily` or `off` |
| `jobs.check_interval_hours` | `3` | scheduler interval for the `jobs` job |
| `jobs.retention_days` | `30` | stale adverts archived after this |
| `jobs.exclude_terms` | long list | title terms that zero a posting |
| `jobs.categories` | `[]` | **overrides only**: `[{id, enabled?, terms?}]` |
| `sync.folder` | `` | shared folder for sync; empty = off |
| `sync.device_name` | host name | how this Mac is named to the others |
| `sync.device_id`, `sync.device_host` | generated | this Mac's sync id and the host it was made on |
| `sync.last_result`, `sync.last_written_hash` | — | last pass (JSON) and the content hash of the last file written |
| `focus.nudge_time` | `09:30` | local time of the daily "your one thing today" reminder, or `off` |
| `focus.nudge_last_sent` | — | local date of the last reminder, so it goes once a day |
| `focus.kinds` | all | JSON list of what Focus suggests: `festival`, `residency`, `writing`, `funding`, `jobs` |
| `jobs.schema_version` | `2` | bumped when the settings shape changes; also gates a one-off migration in `seed.ts` |

## 5. Event protocols (server-action wire contracts)

A form posts `FormData`; the action reads named fields. **Those names are the API.** Rename one and the
feature breaks silently — nothing type-checks across the form boundary. Change both sides in one commit.

| Action | Fields (post) | Effect |
| --- | --- | --- |
| `saveJobSettingsAction` | `jobs_enabled`, `loc_IE` / `loc_GB` / `loc_DE` / `loc_GE`, `include_remote`, `min_score`, `digest`, `exclude_terms`, `cat_<categoryId>`, `kw_<categoryId>` | settings write (categories as overrides) → `rescoreAllJobs()` → revalidate `/settings` + `/jobs` |
| `setAiSettingsAction` | `llm_enabled`, `provider`, `cap`, `model`, `base_url` | writes provider/cap/model (model stored per provider too) |
| `saveAiKeyAction` | `key_provider`, `intent` (`save` or `clear`), `key` | keychain write/delete, clears secret cache; failure redirects `?ai_key_error=` |
| `addOpportunityByHandAction` | `title funder url deadline amount kind disciplines eligibility notes` | typed add, no AI → redirect to the opportunity, or `?add_error=` back to `/research` |
| `captureUrlAction` | `url` | capture → redirect to the opportunity, or `?capture_error=` back to `/research` |
| `binOpportunityAction` / `unbinOpportunityAction` | `id` | sets/clears `archived` |
| `toggleJobStarAction` | `id` | flips `starred` |
| `startApplicationFromJobAction` / `…FromOpportunityAction` | `id` | creates from template, redirects `/apply/<id>` |
| `updateRequirementAction` | `id`, `status` | one checklist item |
| `uploadFileAction` | `file`, `id`, `kind`, `title`, `label` | stores bytes, bumps version |
| `attachBankFileAction` | `fileId` (a bank document), `applicationId` | copies it into the application's attached files |
| `keepInBankAction` | `fileId` | copies an attached file into the answer bank shelf (`files.owner_type = 'bank'`, owner `library`) |
| `saveAnswerAction` | `variant`, `language`, `title`, `body` | upserts an answer |
| `insertAnswerAction` | `variant`, `language` | returns text for client-side insertion |
| `createProjectAction` / `updateProjectAction` | `title`, `format`, `stage`, `logline`, `synopsis`, `budget` | project CRUD |
| `addNoteAction` / `addJobNoteAction` | `body` + owning `id` | note row + FTS |
| `takeSnapshotAction` | `id` | freezes a submission manifest |
| `addSubmissionAction` | `projectId`, `outlet`, `kind`, `status`, `submittedAt` (date), `fee` (euros), `response`, `url` | one row per send; repeats allowed |
| `deleteSubmissionAction` | `id`, `projectId` | removes one recorded send |
| `saveSyncSettingsAction` | `intent` (`save` or `stop`), `folder`, `device_name` | sets the sync folder and runs a pass at once; `stop` clears the folder; failure redirects `?sync_error=` |
| `importFromDocumentsAction` | — | imports every list in `<documents>/Imports` → redirect `/settings?import=<summary>` |
| `openDocumentsFolderAction` | — | opens the documents folder in Finder (macOS) |
| `syncNowAction` | — | one sync pass → revalidate `/settings`, `/projects`, `/apply` |
| `focusStartAction` | `subjectId` (opportunity) | creates the application (or reuses one) → `/focus?item=application:<id>` |
| `focusCompleteStepAction` | `subjectId` (application), `requirementId` | ticks that item; a draft becomes Gathering docs → back to the same application |
| `focusMarkSentAction` | `subjectId` (application) | status Submitted + snapshot → `/focus?sent=1` |
| `focusSnoozeAction` | `subjectType`, `subjectId`, `days` (1–60) | `focus_log` snooze row |
| `focusDismissAction` | `subjectType`, `subjectId` | opportunity → bin; application → Withdrawn; source → hidden 120 days |
| `focusAddDeadlineAction` | `subjectId` (source), `closesOn` (YYYY-MM-DD), `title`, `url` | new open opportunity closing 23:59 that day → `/focus?item=opportunity:<id>` |
| `saveFocusSettingsAction` | `kinds` (repeated), `nudge_on`, `nudge_time` (HH:MM) | writes `focus.kinds` and `focus.nudge_time` (`off` when `nudge_on` is absent) |

Query params are contract too: `?binned=1`, `?capture_error=`, `?ai_key_error=`, `?sync_error=`, `?import=`, and the Jobs filters
`q`, `country`, `city`, `category`, `all`, `starred`.

## 6. Data contracts (add optional fields only)

| Type | Fields that matter | Where |
| --- | --- | --- |
| `ScrapedJob` | `externalId`, `title`, `employer`, `url`, `country`, `city`, `remote`, `description`, `contractType`, `seniority`, `salary*`, `currency`, `postedAt`, `expiresAt` | `scrapers/types.ts` |
| `JobBoardAdapter` | `key`, `label`, `transport`, `notes`, `focus`, `defaultConfig`, `pages`, `fetch`, `parse` | same |
| `DocumentResult` | `body`, `etag`, `lastModified`, `notModified` | same |
| `MatchInput` → `MatchResult` | title/description/country/remote/postedAt/boardFocus → `score`, `reasons`, `categoryKey` | `jobs/match.ts` |
| `JobCategory` | `id`, `label`, `description`, `enabled`, `terms{en,de?,ka?}` | `jobs/categories.ts` |
| `SpendSummary` | spend, calls, cap, byFeature, lastError, enabled, hasKey, model, models, keys, provider, baseUrl | `llm/client.ts` |
| `CaptureResult` | `{ok:true,id,cached,costUsd}` or `{ok:false,error}` | `opportunities/capture.ts` |
| `SnapshotManifest` | application, requirements, files, links, takenAt | `applications/service.ts` |
| `ProjectInput` | title, format, disciplines, logline, synopsisMd, stage, status, tags, budgetTarget, currency, targetDate | `projects/service.ts` |
| `SubmissionInput` | projectId, outlet, kind, status, submittedAt, respondedAt, feeCents, response, url, notes | `projects/service.ts` |

New fields are **optional**; absent means "not known", never "no". A parser must never invent a
deadline, salary or location — a wrong value is worse than a missing one.

Canonical format/stage lists live in `src/server/projects/constants.ts` (not in `actions/`, which
server-action modules cannot be imported by scripts). Both the form action and the importer validate
against them, so they cannot drift.

## 7. Layering rules

1. Read SQL only in `queries.ts`; write through a service or `actions/`.
2. A page may import queries, components and actions — never another page's internals.
3. A component may import actions; only client components may hold state.
4. `llm/client.ts` is the only outbound model call; `notify.ts` the only notification write.
5. Anything with a side effect outside SQLite (files, keychain, HTTP, `osascript`) must degrade rather
   than throw into the UI.



