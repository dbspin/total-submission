# Architecture & topology

> Read this before changing structure. For responsibilities and contracts see
> [components.md](./components.md); for "how do I add X" see
> [developer_guide.md](./developer_guide.md); for history see [changelog.md](./changelog.md).

Version 0.1.0 · Next 16 (App Router) · React 19 · SQLite (better-sqlite3) · Drizzle 0.44 · Tailwind 4 ·
Node 26 · macOS.

## 1. What this is

A single-user, local-first desktop-class app for one Irish writer/director. It tracks funding
deadlines, projects and their files, job adverts, events, and applications with their submission packs.
It runs as one Node process on `127.0.0.1:4317` with SQLite on disk, started by the Mac app
(`launcher/MenuBar.swift`) or, installed from source, by launchd.

There is **no account, no server, no telemetry**. Outbound traffic is (a) fetching public pages
(funding, jobs, events, the person's own place links, film details and previews they ask for), (b) AI
calls they trigger, and (c) the Mac app's check for a new release.

### Design constraints, in priority order

1. **Data belongs to the user.** Nothing is uploaded; the whole state is one folder that can be
   copied to another Mac. Backups are file copies (`VACUUM INTO`), not an export format.
2. **Deterministic before generative.** Scraping, date parsing and matching are literal code.
   A model is called only for URL capture, answer drafting and application checks, and only on a button
   press.
3. **Politeness to sources.** Conditional GETs (`ETag` / `Last-Modified`), one board at a time, a
   per-host gap, and *archive* instead of *delete* when a listing disappears.
4. **Explainability.** Every job score stores its reasons (`matchReasons`); every AI call stores
   tokens and real cost (`llm_runs`). The UI shows both rather than a bare number.
5. **No hidden automation.** The scheduler refreshes and reminds. It never applies, submits, or
   spends above the configured cap.

## 2. Topology

```
                     ┌──────────────────────────── Mac (single user) ───────────────────────────┐
  browser  ─────────▶│  Next server (node)   dev :4317 · installed :4317                       │
  (localhost)        │    ├─ App Router pages ── server components ──▶ queries.ts ──┐          │
                     │    ├─ Server actions   ──▶ domain services ─────────────────▶ │          │
                     │    ├─ API routes: /api/calendar · /api/files/[id]            │          │
                     │    │             /api/applications/[id]/pack · /api/health   │          │
                     │    ├─ instrumentation.ts ──▶ scheduler (in-process, no cron) │          │
                     │    └─ scripts/*.ts (tsx) ──────────────────────────────────▶ │          │
                     │                                                             ▼          │
                     │                              SQLite (WAL) app.db · files/ · raw/ · backups/ │
                     │                              macOS Keychain (provider keys)             │
                     └───────────────────────────────┬────────────────────────────────────────┘
                                                     │ outbound HTTPS only
                              ┌──────────────────────┴───────────────────────┐
                              │ funder sites · 6 job boards · AI provider     │
                              └──────────────────────────────────────────────┘
```

### Processes

| What | How it starts | Notes |
| --- | --- | --- |
| Mac app | `Total Submission.app` | starts the bundled server, shows it in its own window, handles updates |
| App server (source install) | LaunchAgent `ie.totalsubmission.agent` runs `.next/standalone/server.js` | `127.0.0.1:4317`; logs in `~/Library/Logs/TotalSubmission/` |
| Menu-bar helper | LaunchAgent `ie.totalsubmission.menubar` | opens the app; separate process |
| Background jobs | `src/instrumentation.ts` → `startScheduler()` | in-process timers; stop with the process |
| CLI scripts | `npx tsx scripts/*.ts` | import the same modules as the server |
| Dev server | `npm run dev` | also 4317: quit the installed app first. Browse it as `localhost`, not `127.0.0.1` |

### On-disk layout

| Path | Contents |
| --- | --- |
| `data/app.db`, or `~/Library/Application Support/Total Submission/data/app.db` | SQLite database (`-wal`, `-shm` beside it) |
| `data/files/` | uploaded scripts, treatments, proofs — bytes, not blobs |
| `data/raw/` | untouched page snapshots from scraping runs |
| `data/backups/app-YYYY-MM-DD-HHMM.db` | nightly `VACUUM INTO` snapshots, 14-day retention |
| `<backup folder>/total-submission-backup-<stamp>.tar.gz` | full backup (see below); default `~/Documents/Total Submission/Backups` |
| `data/backups/before-restore-<stamp>.tar.gz` | safety copy of the current data, made before every restore |
| `data/backup-status.json` | result of the last backup or restore, outside the database so a restore cannot erase it |
| `~/Documents/Total Submission/` | the person's own material: `Imports/` JSON lists, `Writing/`, their tools. Created on boot, never in the repo (`TOTAL_SUBMISSION_DOCUMENTS_DIR` overrides) |
| login keychain | `ie.totalsubmission.opencode`, `.openrouter`, `.anthropic`, `.custom`, `.google_token_key` |

`TOTAL_SUBMISSION_DATA_DIR` overrides the data root and `TOTAL_SUBMISSION_DB` the file. That is how a
script can act on the **installed** database from the repo (`npm run db:reset` uses the same paths).

## 3. Runtime surfaces

| Surface | Files | Rule |
| --- | --- | --- |
| Pages (read) | `src/app/**/page.tsx` | call `queries.ts` directly; never fetch their own HTTP API |
| Mutations | `src/server/actions/*.ts` (import from `@/server/actions`) | `"use server"`, `FormData` in, `revalidatePath` + `redirect` out |
| HTTP APIs | `src/app/api/**/route.ts` | ICS feed, file bytes, submission zip, health, page preview, share export, places export, version facts |
| Background | `src/server/jobs/scheduler.ts` | idempotent, one instance per process, single-flight per job |
| CLI | `scripts/*.ts` | same modules as the server — no duplicated logic |

Pages showing live state carry `export const dynamic = "force-dynamic"`. Without it Next may serve a
cached render and the user sees stale deadlines — a repeated cause of "it didn't update".

## 4. Request lifecycle

**Read:** route → server component → `getDb()` (singleton; migrates, indexes and seeds on first use) →
`queries.ts` → HTML. No API hop, no JSON, no client cache.

**Write:** `<form action={serverAction}>` → action validates `FormData` → domain service
(`src/server/*/service.ts` or helpers beside the action) → Drizzle transaction → `revalidatePath` →
optional `redirect`. Client components exist only where the browser owns ephemeral state (search box,
answer editor, tab bar, save-on-click forms, help, tooltips and the like).

Server actions therefore carry a **wire contract**: field names in `FormData` are the API. Renaming
one without changing its form silently breaks the feature (see components.md §5).

## 5. Data model

26 tables, defined in `src/server/db/schema.ts`. Migrations in `drizzle/0000_init.sql` …
`0008_cast_crew.sql` are applied automatically on first `getDb()`.

| Group | Tables | Purpose |
| --- | --- | --- |
| Sources | `sources`, `scrape_runs`, `raw_snapshots` | every funder, festival, publisher, residency, market and job board, plus its fetch history |
| Funding | `opportunities`, `research_notes` | schemes/calls with deadlines, amounts, disciplines, archived flag; notes attach to an opportunity or a job |
| Events | `events` | Dublin and Berlin listings, scored, starred, archived when past |
| Jobs | `jobs` | advert, employer, city/country, score, reasons, category, board focus, star, archived |
| Projects | `projects`, `files`, `project_links`, `project_submissions` | the work itself, versioned files, links to funding, and the repeated sends to outlets |
| Applications | `applications`, `application_requirements`, `submission_snapshots`, `answer_bank`, `requirement_templates`, `requirement_template_items` | one row per submission, its checklist, frozen snapshots, reusable answers, template defaults |
| Google (reserved) | `google_accounts`, `doc_sync` | M4 scaffolding; unused until OAuth is configured |
| Focus | `focus_log` | what happened to each Focus suggestion: steps done (the "moved today" count), "not now" snoozes with an end time, and source skips. Per computer; not synced |
| System | `notifications`, `llm_runs`, `settings`, `job_state` | inbox, cost ledger, settings overrides, scheduler bookkeeping |
| Sync | `sync_tombstones`, `sync_aliases` | deletions to pass on to other computers; other computers' ids for rows this one already had |

### Invariants

- **An application has exactly one subject.** `applications_subject_insert/_update` triggers abort any
  row where both or neither of `opportunity_id` / `job_id` is set. A CHECK constraint would need a
  table rebuild; SQLite can add triggers without one.
- **Nothing is deleted for being unseen.** `opportunities.archived` and `jobs.archived` are set by the
  bin button and by the retention sweep. Queries exclude archived by default, and the bin has a view
  plus a Restore action.
- **Settings are overrides.** `settings` holds `key`/`value` text. Category vocabulary is stored as
  `[{id, enabled?, terms?}]` only — improving a built-in keyword list ships to existing installs.
- **Search is a mirror.** Six FTS5 tables (`opportunity_fts`, `note_fts`, `project_fts`,
  `application_fts`, `answer_fts`, `job_fts`) mirror their source `rowid`s and are kept correct by
  `AFTER INSERT/UPDATE/DELETE` triggers created in `search-index.ts`. Never write to them directly.
- **Writing submissions repeat; funding rounds do not.** `project_submissions` allows any number of
  rows per project (one story to twenty magazines), while `applications` stays one row per funding
  round with a checklist and a snapshot. Do not merge the two: they answer different questions.
- **Synced tables keep `updated_at` honest.** `projects`, `applications`, `project_submissions` and
  `application_requirements` have `*_sync_touch` triggers that bump `updated_at` on any update that
  left it unchanged, and `*_sync_tombstone` triggers that record deletions (cascades included). Both
  are created in `sync/triggers.ts`. Sync's newest-wins merge depends on them.
- **Secrets never reach SQLite.** Keys live in the keychain with an env fallback; `settings` stores
  only the provider name, model ids and cap.

## 6. Pipelines

**A · Funding ingestion** (`scrapers/run.ts` → adapter → `opportunities`)
Conditional fetch → adapter parse (`ScraperAdapter`) → date parsing (`scrapers/dates.ts`) → upsert by
URL → unseen rows of that source archived → `scrape_runs` row. Errors are recorded per source and
never abort the batch.

**B · Job ingestion** (`jobs/run.ts` → adapter → `jobs`)
Conditional (or forced) fetch → adapter parse with board config (`city`, `language`, `focus`,
`keywords`) → normalise (salary, contract, seniority, fingerprint) → country filter → **scoring gate**:
a general board's advert that matches no enabled category *is not stored at all*; a specialist board
scores from the board alone → upsert / merge duplicates by fingerprint → unseen rows archived →
`scrape_runs`.

**B2 · Event listings** (`events/run.ts` → adapter → `events`)
For each page of a listing: robots.txt check (`scrapers/robots.ts`) → polite fetch → adapter parse.
Every HTML adapter tries schema.org JSON-LD first and falls back to reading cards by link shape.
Dates resolve in the event's city (Europe/Dublin or Europe/Berlin). Finished events are dropped →
kind and free flag → rows with the same URL folded (earliest start, latest end: a film on several day pages) → upsert by URL, or merged into a twin by fingerprint (title + city + day) →
unseen rows archived, except when the run found nothing at all (a changed layout must not wipe the
list; the source's `last_error` says so instead). `events.dismissed` (the × on a row) is never written by a
run, so a dismissed event stays dismissed; it is local, since events never sync.

**C · Deadline sweep** (`jobs/deadline-sweep.ts`, hourly)
Opportunities closing inside the reminder windows (`deadline.reminder_days`) and applications with
upcoming closing dates get one notification per threshold (deduplicated by kind + entity + day).

**D · Maintenance** (`jobs/maintenance.ts`, with the job check)
Archive stale postings (`jobs.retention_days`, starred exempt), send the digest (`daily` or `off`),
then `backupDatabase()` nightly (`VACUUM INTO`, timestamped, 14-day retention).

**E · Calendar** (`api/calendar/route.ts`) — an unauthenticated ICS of open, unarchived, future
deadlines. Deliberately dumb so `webcal://` works on a phone on the same network.

**My places** (`places/store.ts`, `feeds/`): each link a person adds becomes a `sources` row; links with
an RSS or Atom feed are read by the one generic reader into Research, Jobs or Events.

**F · URL capture** (`opportunities/capture.ts`, on demand only)
Fetch page → strip to 8k chars → SHA-256 cache check → `callJson` with a JSON schema → validate dates
and vocabularies → insert opportunity. A refused call (no key, cap, disabled) writes no ledger row.

**G · Pack export** (`api/applications/[id]/pack/route.ts`) — JSZip assembly of `manifest.json`,
`README.txt`, versioned files, and a link list. No AI involved.

## 6a. Sync between computers

`src/server/sync/engine.ts`. Each computer writes `device-<id>.json` into the folder in
`sync.folder`; no two computers write the same file, so the folder service never sees a conflict.
A pass reads every other computer's file and merges it, then rewrites its own (only when the content
changed).

- **What travels (format version 2):** `projects`, `project_submissions`, `applications`,
  `application_requirements`, `research_notes`, `answer_bank`, `files`, tombstones, the Focus log, a
  copy of each opportunity or job something points at (matched here by `source_id`+`url`, copied in
  when absent), jobs you starred or archived (un-starring does not travel yet), and the settings
  allowed by `isSyncedSetting` (`jobs.*`, `events.*`, `profile.*`, `focus.*`, `ui.look`, a few more;
  never `sync.*`, `llm.*`, anything with token/secret/key, or per-Mac bookkeeping such as `*_last_*`).
  Scraped jobs and events, and `app.db` itself, never travel (a live SQLite file in iCloud can be
  corrupted by two writers).
- **Attached file bytes:** copied to `<sync folder>/files/<sha256>` (content-addressed, so never
  rewritten and never in conflict; over 200 MB stays local). A Mac with the record but not the bytes
  copies them in after checking the hash, never overwriting, and only inside its own files folder.
  `storage_path` is per Mac and is rewritten on arrival. A file deleted elsewhere is deleted here too,
  bytes included. Version 1 apps refuse a version 2 file with "update this one", so update both Macs.
- **Merge:** per row, newest `updated_at` wins. A deletion wins unless the row was edited after it.
- **First contact:** a remote row whose id is unknown is matched by a natural key (project title;
  outlet + submitted day; application title + subject; checklist label) before being inserted, and
  the pairing is kept in `sync_aliases`. That stops the same list imported on two Macs doubling.
- **Identity:** `sync.device_id` is regenerated when the host name changes, so a copied data folder
  does not pose as the original machine.
- **iCloud:** evicted files (`.device-….json.icloud`) are asked for with `brctl download` and picked
  up on the next pass.
- Covered by `npm run smoke:sync` (two throwaway data folders, one shared folder).

## 6b. Shared projects

`src/server/shared/space.ts`. One folder per shared project: `space.json`, `member-<id>.json` (one per
computer, written only by it) and `files/<sha256>`. It reuses `mergeSnapshot` with a scoped snapshot
(the project and its submissions, applications, checklists, notes, files) and two options: `holdBack`
and `matchByNaturalKey: false`. Clash rule: `shared_base` stores each row's `updated_at` as of the last
time the other side's copy matched; changed on both sides and different means a row in
`shared_conflicts`, untouched until chosen. A choice writes the row with a fresh `updated_at` and the
member file lists it under `resolutions`, so the other side applies it instead of asking. Tombstones
travel only for rows in `shared_base`. Not covered: answer bank (global), activity log (next).
A space's folder need not be a synced one: a **mailbox** is a folder the app owns at
`<data>/shared/<space id>` with the same layout (`startSharingMailbox`, `adoptSpace`, `isMailbox`). Anything
that carries `space.json`, `member-<id>.json` and `files/` to the other Mac is a transport; merge, clashes and
Activity run on the mailbox unchanged. The **update file** (`shared/update-file.ts`, `.tsshare`, gzipped JSON
of `space.json`, one member file and the attached files) is the first transport: `buildUpdate` makes this
Mac's, `acceptUpdate` writes the other side into the mailbox (creating it and joining if the space is new)
and runs `syncSpace`. `/api/share/update` serves both ends. The **direct connection**
(`shared/peer.ts`, Hyperswarm) is the second: both apps join a topic derived from a secret on the public
Hyperswarm DHT, hole-punch, and swap update files over an encrypted stream ("send mine, take yours in, send
mine again if that changed it"). Nobody is let in on the topic alone: each side proves it knows a secret
(an HMAC over two fresh nonces). Two secrets: the **invite code** (`TS-` + 20 characters of a 32-letter
alphabet, 100 bits, single use, a day), whose proof earns a **pair secret** (32 random bytes, kept per space in
the setting `shared.peer_secret.<space id>`, never synced because of "secret" in the name) that is the only way
back in afterwards. `createInvite`, `joinByCode`, `peerTick` (the `shared-direct` job runs it every minute:
joins the topics of every pair secret and open invite, leaves gone ones, pushes new changes, and leaves the
network entirely when nothing is shared this way) and `peerStatus` are the API. A file for a space the proven
secret doesn't cover is refused before it is opened. Stopping sharing forgets both secrets. State lives on
`globalThis` because the scheduler and the route handlers are separate module graphs. `npm run peer:check`
runs two processes through the real network (so it is not part of `npm run check`). Native code: `hyperswarm` and its
native packages are in `serverExternalPackages`, and `build-macos-app.sh` copies the `udx-native` and
`sodium-native` prebuilds for the build's architecture into the app, because the build's file tracing misses
them (without that the server fails with "Cannot find addon").
Covered by `npm run smoke:shared` and `npm run smoke:mailbox`.

## 7. Scheduling

Defined in `scheduler.ts` as `JOBS`. Intervals are read at decision time, not at boot, so a settings
change takes effect without a restart.

| Job | Interval | Does |
| --- | --- | --- |
| `sources` | 6 h | funding refresh across all enabled sources |
| `deadlines` | 1 h | deadline + application reminder sweep |
| `jobs` | `jobs.check_interval_hours`, default 3 h | board refresh → re-score → retention → digest |
| `events` | 12 h | Dublin and Berlin listings → archive finished events |
| `sync` | 5 min | sync with other computers through the shared folder; "not set up" until a folder is chosen |
| `focus-nudge` | 10 min | sends the daily "your one thing today" reminder once, at or after `focus.nudge_time`; `off` disables it |
| `backup` | 24 h | `VACUUM INTO` snapshot, prunes older than 14 days |
| `full-backup` | 6 h check | if `backup.auto` is `true` and the newest archive is over a week old, runs a full backup |

Rules for anything added here: it must be idempotent (safe to run twice), bounded (finish or time out),
and it must record its outcome. Scheduler bookkeeping lives in the **`job_state`** table
(`last_run_at`, `last_status`, `last_error`), written by `recordRun()`; Settings reads that table, not
`settings`. Overlap is prevented by an in-memory `running` set, so a slow run is skipped rather than
stacked — state that must survive a restart therefore has to be in SQLite, not in that set.

## 8. AI path

`callJson()` in `src/server/llm/client.ts` is the only place an outbound model request happens;
`spendSummary()` is the only reader of the ledger. Everything else (matching, dates, dedupe) is
deterministic code.

```
callJson({feature, system, user, schema})
   ─▶ llm.enabled?            no → {code: "disabled"}          (no ledger row)
   ─▶ key for provider?       no → {code: "no_key"}            (no ledger row)
   ─▶ modelFor(provider)?     no → error "No model id set"
   ─▶ monthly cap reached?    yes → {code: "cap_reached"}      (no ledger row)
   ─▶ POST /chat/completions, or /openai/v1/responses for GPT ids
   ─▶ read usage → recordRun(feature, model, tokens, cost)     (also on HTTP error)
   ─▶ JSON.parse against the supplied schema
```

- Callers: `opportunities/capture.ts` (capture) and `llm/drafting.ts` (draft an answer, check an
  application).
- Providers (`llm/providers.ts`): `opencode` (default), `openrouter`, `anthropic` (official SDK) and `custom`
  (any OpenAI-compatible base URL; https, or http to this computer). `aiReady()` gates every AI control.
- Keys are read from the macOS keychain (`ie.totalsubmission.<provider>`) with an env fallback; they
  never touch SQLite.
- Models are per provider (`llm.model_opencode`, `llm.model_openrouter`), so switching provider does
  not inherit the other's id. `llm.model_extract` mirrors the active one for older callers.
- Budgets are `llm.monthly_cap_usd` (default 2, `0` disables spending) and `llm.enabled`. Refusals are
  not billed and not written to `llm_runs`, so the spend panel never shows phantom calls.

## 9. Extension points (the short version)

| Want to… | Touch | See |
| --- | --- | --- |
| add a job board | `jobs/adapters/*`, register in `jobs/registry.ts`, seed a `sources` row | developer_guide §4 |
| add a funding source | `scrapers/*.ts` + registry + seed row | developer_guide §5 |
| change what counts as a match | `jobs/categories.ts`, `jobs/relevance.ts`, `jobs/match.ts` | components.md §4 |
| add a UI section | `src/app/**/page.tsx` + a component; mutation in `server/actions/` | developer_guide §6 |
| add a table | `schema.ts` → `drizzle-kit generate` → migrate | developer_guide §8 |
| add an AI feature | `callJson` with a new `feature` name | developer_guide §9 |

## 10. Non-goals (deliberate, not missing)

- **No auth.** The server binds to loopback and is started per-user. Do not expose it to a network
  without putting a proxy in front; the calendar feed in particular is public by design.
- **No background AI.** Every AI use is a button. Nothing spends money while the user is away.
- **No sync server.** Two Macs share projects and applications through a folder that iCloud Drive,
  Dropbox or similar already keeps in step (see §6a below). Nothing runs in the cloud that belongs to
  this app, and the scraped job and event lists stay per machine.
- **No LinkedIn/Indeed/Glassdoor scraping.** Their terms forbid it; those roles are captured by hand.
- **No speculative deadlines.** If a page does not publish a date, the field stays empty and the UI says
  "dates unverified" rather than inventing one.

## 11. Where to look next

| Question | File |
| --- | --- |
| What does this module own, and what is its contract? | [components.md](./components.md) |
| How do I add a board / column / page safely? | [developer_guide.md](./developer_guide.md) |
| What changed, when, and why? | [changelog.md](./changelog.md) |
| What was asked for in the last interface pass? | `docs/PLAN-*.md` |

## Full backup and restore

`src/server/backup/full.ts`. A backup: `better-sqlite3`'s `backup()` copies the live database page by
page (consistent, non-blocking) into a temp folder, `integrity_check` runs on the copy, `tar -czf`
packs it with `manifest.json` and the data folder's `files/`, `raw/` and `imports/`, the archive is
read back, then renamed from a `.partial` name to `total-submission-backup-YYYY-MM-DD-HHMMSS.tar.gz`
in the chosen folder (`backup.folder`; default `~/Documents/Total Submission/Backups`). Older archives
beyond `backup.keep` are removed; only files with our prefix are ever touched. The live database is
never written outside the data folder. API keys (keychain) are not included. Status is in memory while
it runs (`GET /api/backup`) and in `data/backup-status.json` afterwards.

A restore refuses anything that is not a backup (entry names are allow-listed, links rejected, schema
newer than the app rejected), unpacks into `data/.restore-*`, checks the database, saves a safety copy
into `data/backups/`, then closes the connection and swaps files with renames (rolled back on
failure) and reopens, which migrates an older database. `backup.*` settings of this Mac are kept.
Settings keys `backup.folder`, `backup.auto` (default off), `backup.keep` (default 8) never sync.
