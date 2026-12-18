# Total Submission

A local-first tool for researching funding, tracking projects and preparing submissions — built
for a writer/director working between film and literature in Ireland.

Everything runs on this machine. The only data that leaves it is an AI request you explicitly
trigger.

> ### Status and disclaimer
>
> - **A hobby project.** Made by one person in their spare time. It may change, break or stop being
>   maintained at any time, without notice.
> - **Provided "as is"**, without warranty of any kind. Use it at your own risk.
> - **Your data stays on your computer.** The app is local-first: everything you enter is stored on your
>   own Mac, and the maker holds none of it and cannot see or recover it. Only what you choose to send
>   leaves the Mac: an AI request you ask for, a sync folder if you turn sync on, and the public web
>   pages the app reads.
> - **Back up your data.** Software can fail. Keep your own copies of everything you enter: the app can
>   export your projects (Settings → Share) and keeps nightly snapshots (Settings → Backups), but those
>   sit in the same data folder as the database, so copy that folder somewhere else now and then.
>   Installed copies keep it in `~/Library/Application Support/Total Submission`.
> - **Other sites' rules.** The app reads public listings (funding calls, job boards, events, training)
>   from the sites that publish them, on your own Mac, as you. You are responsible for respecting each
>   site's terms and rules; if a site asks not to be read this way, don't use that source.
> - **Not advice, and check the original.** Nothing here is professional, legal or financial advice.
>   Deadlines, funding calls, jobs, events and listings are gathered automatically and can be wrong, out
>   of date or missing. Always check the original source before you rely on it or apply. A deadline
>   shown in the app is a pointer, never a promise.
> - **Not affiliated** with FilmFreeway, Submittable, IMDb or any funder, festival, publisher, employer
>   or other organisation the app lists.
> - **Unsigned app, "Open Anyway".** The app isn't signed with an Apple Developer ID, so macOS will
>   probably refuse to open it the first time. Drag it to Applications and open it once, then open System
>   Settings → Privacy & Security, find the message about "Total Submission", click **Open Anyway** and
>   confirm. (Older macOS: right-click the app and choose Open.) Only do this for a copy from this
>   project's own releases page.
> - **Updates** are downloaded from this project's GitHub releases. They keep your data, but back up first.
>
> The same words are in [DISCLAIMER.txt](DISCLAIMER.txt), in the disk image, in every release's notes and
> in the app (shown on first launch; Settings → Status and disclaimer; Help → About).

## Status

**All milestones through M5 are implemented and installed.** Funding deadlines are harvested
automatically, six job boards are checked every three hours, and the whole thing runs as a menu-bar app
that starts at login. M4 (Google Docs) is the only outstanding milestone, and it waits on a Google Cloud
OAuth client.

| Milestone | Content | State |
| --- | --- | --- |
| M0 | Scaffold, schema, migrations, FTS5 search, three-tab shell, seeded sources | done |
| M1 | Deadline harvesting (Arts Council, Screen Ireland), radar, reminders, calendar feed, scheduler, macOS launcher | done |
| M1.5 | Jobs: six boards (IE/UK/DE/GE), deterministic matching, Jobs tab, Settings → Job search | done |
| M1.6 | Application parity: polymorphic applications, templates, checklists, snapshots | done |
| M2 | Projects: files with versions, project ↔ scheme links, files inside snapshots | done |
| M3 | Apply board, answer library, pack export | done |
| M4 | Google Docs: OAuth, import/export, template generation | next — needs an OAuth client |
| M5 | AI client, cost ledger and cap, URL capture, outcome analytics, backups UI | done |
| M7 | Focus: one suggestion at a time with its next step, snoozes, sprint timer | done |
| M6 | Events: fine art, underground and cheap things to do in Dublin and Berlin from eleven listings, scored, robots.txt-checked | done — live parsing unverified |

## Documentation

Start with **[docs/README.md](docs/README.md)**. The four working documents are:

| File | Read it for |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | topology, processes, storage, data model, pipelines, scheduling, the AI path |
| [docs/components.md](docs/components.md) | which module owns what, state models, server-action field contracts |
| [docs/developer_guide.md](docs/developer_guide.md) | setup, verification ladder, extension recipes, invariants, known traps |
| [docs/changelog.md](docs/changelog.md) | every change, why it happened, and how it was verified |

They exist so a change does not require reading the whole codebase first. Update them in the same commit
as the code.


## Install as a Mac app

### The app (recommended)

`Total Submission.app` is a self-contained Mac app: it carries its own copy of Node and the
server, so the Mac it runs on needs nothing else installed (macOS 13 or later).

Get it in one of two ways:

- **Download it.** Take the disk image from the latest *Build N* under *Releases*. Builds are
  Apple Silicon only (the last Intel one is build 30).
- **Build it here.** `npm run build:mac-app` writes `dist/Total Submission.app` and a `.dmg`
  next to it. Needs Node 20+ and the Xcode Command Line Tools on the building Mac only.

Drag the app into Applications and open it. It starts its server on `127.0.0.1:4317` and shows
the app in its own window, with a Dock icon and the usual Mac menus (⌘1–6 jump between sections,
⌘[ and ⌘] go back and forward, ⌘, opens Settings). Downloads go to your Downloads folder; links to
websites open in your browser. Closing the window keeps the app running in the menu bar, where
there is also **Open at login**; **Quit Total Submission** (⌘Q) stops the server. Data stays in the same place as before, so an
existing library carries over.

The app is not signed with an Apple Developer ID, so the first time you open a downloaded copy
macOS will refuse it. Open **System Settings → Privacy & Security**, scroll down and click
**Open Anyway** (or run `xattr -dr com.apple.quarantine "/Applications/Total Submission.app"`).
A copy you built yourself opens straight away. To sign and notarize, build with
`SIGN_IDENTITY="Developer ID Application: …"` and `NOTARY_PROFILE=<notarytool profile>`.

### Releasing a new build

Releases are built on your own Mac, which costs no GitHub Actions minutes. On an Apple Silicon
Mac, with `master` pulled and no uncommitted changes, run:

```sh
npm run release:mac
```

It builds the app and publishes the next *Build N* release, which every installed copy then
offers as an update. It needs the GitHub CLI, set up once with `brew install gh` and
`gh auth login`. `DRY_RUN=1 npm run release:mac` builds without publishing.

Merging to `master` no longer builds anything on GitHub. To build there anyway, open
*Actions → Mac app → Run workflow* (tick *Publish a release* to release it); Mac machines count
at 10× against the free minutes.

### Updates

The app updates itself from those GitHub releases, so it never needs reinstalling. It looks for a
newer build shortly after it opens and every six hours after that. When one is there, the menu bar
shows **Install update (build N)…**; **Check for updates…** looks straight away. Installing stops
the server, swaps in the new app and reopens it. Your data is not touched, and database changes
apply on the next start.

The repository is private, so the app needs a GitHub token that can read it. Make one once: on
github.com, **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
Generate new token**, choose only this repository, and give it **Contents: Read-only**. Then use
**Set GitHub token…** in the menu bar on each Mac. The token is kept in the login Keychain
(service `ie.totalsubmission.github`).

Only the app updates itself; the LaunchAgent install below updates with `git pull` and a re-run.

If you used the older LaunchAgent install below, run `npm run uninstall:macos` first (it keeps
your data), so the two don't run side by side.

### From the source folder (LaunchAgents)

```bash
npm run install:macos     # build → copy → LaunchAgents → opens the app
npm run uninstall:macos   # stops agents, removes app; keeps your data
npm run uninstall:macos -- --purge   # ...and deletes the data too
```

This registers two LaunchAgents: the server (`ie.totalsubmission.agent`, bound to `127.0.0.1` only)
and the menu-bar controller (`ie.totalsubmission.menubar`). Both restart on crash and start at
login. Re-run `npm run install:macos` after a `git pull` to update.

The menu bar shows whether the server is up, how many deadlines fall this week, and offers
Open / Open data folder / Restart server / Quit.

## Use it on more than one Mac

Settings → **Sync between computers**: pick a folder that iCloud Drive (the default), Dropbox or
similar keeps in step, and do the same on the other Mac. Projects, writing submissions and
applications (with their checklists), research notes, your answer bank, attached files, the jobs you
starred or archived, your Focus choices and your preferences then stay the same on both, checked
every five minutes or with **Sync now**. The later edit wins. Jobs and events the app finds by
itself stay on each Mac (each one finds its own), and so do API keys. The database file itself is
never put in iCloud; the app carries the rows instead, which is safe with two Macs writing.
Both Macs need the same version of the app. To keep `~/Documents/Total Submission` (Imports,
Writing, Tools) identical too, move that folder into iCloud Drive and leave a link at the old path.

## Your own lists and files

Your projects, submissions and applications live in the app's database. Lists you bring in yourself
(JSON exported from a spreadsheet, for example) go in **`~/Documents/Total Submission/Imports`**, never
in this repository. Settings → **Import from your documents** reads them. The folder's README explains
the format.

## Getting started (development)

```bash
npm install
npm run db:reset     # create the database and seed the source directory
npm run dev          # http://localhost:4317
```

Useful checks:

```bash
npm run typecheck     # tsc --noEmit
npm run smoke         # writes, searches and cleans up a test row
npm run scrape:dry arts_council   # parse a source without touching the database
npm run scrape        # run every connected source (--force, --quiet)
npm run job deadlines # run one scheduled job immediately
npm run build         # production build (standalone output)
curl localhost:4317/api/health
```

`npm run db:reset` deletes the local database. Don't run it once you have real data in it.

## Where things live

```
data/                 SQLite database, uploaded files, raw scrape snapshots (gitignored)
drizzle/              generated SQL migrations (committed)
launcher/MenuBar.swift  native menu-bar controller; inside the .app it also runs the server
scripts/              install, migrate, seed, scrape, job and smoke-test entry points
src/app/              routes — research, projects, apply, settings, notifications
src/app/api/          health + calendar feed
src/components/       shell, tabs, header search, research actions
src/server/db/        schema, connection, FTS index, seed data
src/server/scrapers/  HTTP, date parsing, Arts Council + Screen Ireland adapters
src/server/jobs/      scheduler, deadline sweep, backups
src/server/           queries, secrets (Keychain), search, notifications
```

In the installed app the data folder moves to
`~/Library/Application Support/Total Submission/data`, and logs to `~/Library/Logs/TotalSubmission`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `OPENCODE_API_KEY` | Paid model access via `https://opencode.ai/inference`. In the installed app this lives in the macOS Keychain instead: `security add-generic-password -a totalsubmission -s ie.totalsubmission.opencode -w <key>` |
| `TOTAL_SUBMISSION_DATA_DIR` | Override the data folder |
| `TOTAL_SUBMISSION_DB` | Override the database file |
| `TOTAL_SUBMISSION_PORT` | Change the port (default 4317) before installing |

AI is optional. With no key, everything except AI-assisted extraction and drafting still works:
scraping is deterministic and costs nothing, and search runs on SQLite FTS5.

## Jobs

Six boards feed the Jobs tab:

| Board | Market | Transport |
| --- | --- | --- |
| IFTN Jobs | Ireland — film & TV | HTML |
| Performing Arts Forum | Ireland — theatre & dance | HTML |
| ArtsJobs | UK & Ireland — culture | HTML |
| jobs.ac.uk | UK + Irish universities | HTML |
| Arbeitnow | Germany | JSON API |
| jobs.ge | Georgia (Tbilisi and the regions) | HTML |

LinkedIn, Indeed and Glassdoor are deliberately **not** scraped — their terms forbid it, and
pretending otherwise would just break. Roles there are captured by hand.

Matching is literal and local, so it costs nothing per posting:

```
title keyword hit      +40   (+5 per extra category, capped at +10)
description-only hit   +20   (curated arts boards only, see below)
curated arts board     +25   (and 30 with no keyword hit at all)
location               +20   (remote +15 instead)
posted within 7 days   +10
```

Categories decide what is listed. The Jobs tab shows postings at or above the threshold by default;
"Every posting" reveals the rest. A general board (Arbeitnow, jobs.ac.uk) must match a category **in
the title** to be stored at all — a 6,000-character advert will mention "editor" or "production"
somewhere, and that is not a job for a writer/director. Specialist boards keep the benefit of the
doubt: their listings score from the board alone, so a quiet week still shows something.

Place chips (Dublin, Berlin, London, Tbilisi) filter on the city text the board published, so
"Dublin 2" and "Berlin, Germany" both match. Each carries the count it would show and stays visible
at zero — an empty Berlin is an answer, not a missing button.

An exclusion list (editable) is what keeps generic words usable: without it, "director" matches
"Director of Pricing Operations". Everything — locations, the seven job categories with English,
German and Georgian keywords, the score threshold, the exclusion list — is editable at
**Settings → Job search**, and saving re-ranks the whole table immediately.

Postings unseen for 30 days, or expired more than a week ago, are archived rather than deleted.
Starred roles are exempt, and notes live on the advert just like they do on an opportunity.

## The Apply board and answer bank

The Apply tab is a five-column board (Draft → Gathering docs → Ready → Submitted → Decided). Each
card carries a Job/Funding badge, checklist progress and a status picker, so moving something along
is one click. Marking an application *submitted* takes a snapshot and records the date, in one step.

**Answer bank** (`/apply/answers`) stores reusable text at fixed lengths — bio, CV profile, synopsis,
statement, project description, cover letter — with English and Gaeilge variants and a live word
count against each entry's limit. Every checklist field offers an *Insert* menu, so a 100-word bio is
never retyped.

**Pack export** (`/api/applications/<id>/pack`) builds a zip from the current state:

```
manifest.json   every answer, checklist state and file hash
files/CV.pdf    versioned document names, e.g. "Treatment v2.pdf"
README.txt      one-page summary
```

The zip and the snapshot share one manifest builder, so what you download and what you hashed can
never drift apart.

## Projects and files

A project holds the work itself: logline, synopsis, stage, budget target, and its files.

Uploads land in `data/files` (or the Application Support equivalent) under a UUID-prefixed name.
Every file is hashed with SHA-256 and **versioned by title**, so re-uploading `Treatment.pdf`
creates v2 and the v1 bytes stay on disk. Files are served back through `/api/files/<id>`.

Two things make this more than a folder:

- **Files reach the snapshot.** Attaching a CV to an application puts it in the submission
  manifest as `{ title, sha256, storagePath }`, so the pack hash covers documents as well as
  answers.
- **Schemes are suggested per project.** Format and disciplines are matched against open
  opportunities (shared discipline ×3, open now ×2, closing within 90 days ×2), with the reason
  shown and a one-click Link. Suggestions are rules, not a model — no API cost.

The upload limit is 25 MB per action (`serverActions.bodySizeLimit`), which is enough for a
screenplay, a treatment and a budget spreadsheet.

## Apply — one tracker for funding and jobs

A funding application and a job application are the same shape of problem, so they live in the same
place:

```
Jobs / Research  →  "Apply"  →  application created from a template
                                    ↓
                    checklist (CV, cover letter with a 400-word limit, references…)
                                    ↓
                    answers drafted with a live word count
                                    ↓
                    snapshot: manifest v1 + SHA-256, taken automatically on submit
```

Five templates ship: general job, film & TV role, lecturing post, Screen Ireland development, and
Arts Council bursary/project award. The right one is chosen from the job's matched category or the
scheme's publisher, and every item can be added, reworded or removed.

`applications` stores `subject_kind` plus a nullable `opportunity_id` **or** `job_id`, and a pair of
SQLite triggers enforce that exactly one is set — a CHECK constraint would have required rebuilding a
table that two others reference. The title, organisation, advert URL and deadline are copied onto the
application at creation, so pruning an old advert never damages your history.

Snapshots contain the answers as well as the files: an application that is only form fields still has
to be provable. The manifest is stored verbatim and hashed, so the hash can be re-verified later.

The reminder sweep also covers applications: "closes in 2 days, 3 of 6 checklist items done."

## AI spend, capture, outcomes and backups

**One AI path, one ledger.** All AI calls go through `src/server/llm/client.ts`, which records real
cost from the provider's `usage` into `llm_runs`. A monthly cap (default $2) stops spending, a
missing key disables the feature with an explanatory message, and a refused call writes no ledger row.
GPT-family models go to `/responses`, open models to `/chat/completions`, chosen by the model name.

**URL capture** is the one AI feature: paste a funder page with no adapter and it comes back as a
structured opportunity. Results are cached by page content hash, so no page is parsed twice.

**Outcomes** on the Apply tab count applications, success rate across decided ones, and requested vs
awarded totals, with a per-organisation line. **Gap checks** flag missing `document`/`signature`
requirements on each board card — the tax-clearance problem, caught early.

**Backups** run nightly at 03:00 into timestamped `VACUUM INTO` snapshots, pruned after 14 days, with
a "Back up now" button and a size/date list in Settings.

## How the deadline engine behaves

- **Nightly, not continuous.** Sources are checked every 6 hours with conditional GETs, so an
  unchanged page costs a 304 and a few hundred bytes.
- **Reminders fire once per threshold.** A deadline 12 days out raises the 14-day reminder only —
  not 30, 14 and 7 as it approaches. Thresholds live in `deadline.reminder_days`.
- **Timezones are explicit.** Funders publish wall-clock times; they are resolved against
  `Europe/Dublin` (UTC+1 in summer, UTC+0 in winter) and rendered back in Irish time.
- **Assumptions are visible.** When a year has to be inferred or no time is published, the deadline
  gets a lower confidence score and the UI shows a warning instead of pretending to be certain.
- **Closures are soft.** An opportunity that disappears from a page is marked `closed`, never
  deleted, so your notes and history survive.
- **Subscribable calendar.** `/api/calendar` is a plain ICS feed with a 7-day alarm — subscribe once
  with `webcal://` and deadlines land on your phone with no notification infrastructure.
- **Sleep-safe.** A laptop misses 06:00 sometimes, so the scheduler asks "is this job overdue?"
  every minute and catches up on the first tick after wake.

## Design notes

- **Deterministic first.** Funders publish deadlines as plain HTML. Each source gets a small
  adapter; the LLM is only a fallback for pages nobody has written an adapter for, and results are
  cached by content hash so a page is never parsed twice.
- **Search is local.** SQLite FTS5 with porter stemming, kept in sync by database triggers, so no
  index ever drifts from the data.
- **Nothing destructive silently.** Bulk imports collapse into one notification, parse failures
  surface as an error in the UI, and the previous night's opportunities are untouched.
