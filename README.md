# Total Submission

A local-first Mac app that tracks funding deadlines, jobs and events for working artists, and keeps
your applications and submissions in one place. No account, no cloud, no telemetry.

![Focus: one suggestion at a time, with the next step](docs/screenshots/focus.png)

## What it is

Writers, filmmakers and other freelancers lose track of calls, deadlines and what they already sent
where. This app watches public funding pages and job boards for you, then helps you work through
them: a calendar feed, a checklist per application, an answer bank for the bio you keep retyping, and
a record of what you submitted and when.

It was built for one writer/director in Ireland, so the built-in sources lean Irish (Arts Council,
Screen Ireland, IFTN, Screen Skills Ireland) with some UK, German and Georgian job boards and Dublin and
Berlin event listings. The source list is data, not code, and you can add your own funding pages and
places. A first-run setup lets you pick art forms, job types and countries (Ireland, UK, Germany,
Georgia, the US and more) and the app filters to match.

## Why local-first

- **Your data stays on your Mac.** Projects, applications, notes and files live in a SQLite database and
  a folder in `~/Library/Application Support/Total Submission`. There is no server and nobody to
  hold your data, so nobody can see or recover it for you.
- **No account, no telemetry.** The only traffic out is fetching public web pages, plus an AI request
  if you press the button for one (it needs your own API key and has a monthly spend cap, default $2).
  AI is optional; without a key everything else works.
- **Sync is a folder you choose.** To use two Macs, point both at a folder that iCloud Drive or
  Dropbox keeps in step. The database file itself is never put there; rows are exchanged instead.
- **Share without a server.** Export projects to a file and import them into someone else's copy.
- **Backups are plain files.** Settings → Backup writes one dated `.tar.gz` (database snapshot, attached files, saved pages) to a folder you choose, weekly if you like, and restores from it after a confirmation. A nightly database-only snapshot is kept 14 days as well.

## Features

- **Research:** deadlines harvested from funder pages every 6 hours (conditional GETs, robots.txt
  respected), with a visible confidence warning when a date had to be inferred. Subscribable ICS
  calendar feed with a 7-day alarm. Paste a funder page with no adapter and an optional AI call turns it
  into a structured entry, cached by content hash.
- **Jobs:** six boards checked every three hours, scored by transparent keyword rules, each score with
  its reasons. LinkedIn, Indeed and Glassdoor are deliberately not scraped.
- **Events:** things to do in Dublin and Berlin from public listings, filtered by day, city and kind.
  A title opens a detail page in the app (when, where, price, why it scored) with **Preview here**
  and **Open original**.
- **Focus:** one suggestion at a time with its next step, snooze options and a 5, 15 or 25 minute
  sprint timer. Built for people who freeze at a long list.
- **Projects:** logline, synopsis, stage, cast and crew, and versioned files (SHA-256, re-uploads make
  v2 and keep v1). Schemes are suggested per project by plain rules.
- **Apply:** a five-column board, checklist templates, word limits, an answer bank with English and
  Irish variants, and a zip pack export. Marking something submitted takes a snapshot with a hash.
- **My places:** add your own city or region (anywhere, not just Ireland, the UK, Germany and Georgia)
  under Settings, with links to job boards, funders, training and event listings. An RSS, Atom or
  `.ics` feed is read by the app (robots.txt respected, failures flagged); a link with no feed stays a
  link. A quiet **+ place** chip in Jobs, Research and Events adds one without leaving the page.
  Places travel as small packs; starter packs for the US, the Nordics and Benelux/France are offered
  in Settings and first-run setup. See [`packs/`](packs/README.md).
- **Sample data:** one click (first-run setup or Settings) fills the app with clearly fictional
  projects, applications, calls, jobs and events so you can look around. A banner shows while they
  are there; "Clear sample data" removes exactly them. Sample rows carry a `sample-` id, so they
  never sync, export or take part in imports.
- **Imports:** past submissions from Submittable and FilmFreeway exports.
- **Read the original** inside the app, and keep notes on any listing.
- **Money and dates:** pick the currency symbol and day/month order in Settings; amounts and dates
  follow it everywhere.
- **Search:** the header search works on Research, Jobs, Events, Focus and Settings (no search across
  the whole app). ⌘K focuses it.
- **Calm or loud:** a high-contrast look and a quieter one, switched in the header.
- **Dark mode:** both looks come in dark. It follows the computer's light/dark setting by default (live); Settings → Appearance forces light or dark.
- **Celebration:** marking an application submitted gives a tick burst and two soft synthesised bell notes (quiet, works offline). Only on your own action; Settings → Celebration switches sound and animation off; Reduce Motion gives a calm tick.
- **Settings save as you click,** with no Save button to forget.
- **Quiet by default:** Mac notifications are off until you turn them on, and then arrive grouped.
- **Settings carry over:** updates keep your settings and data; older settings files keep working.

![Research: deadline radar and tracked sources](docs/screenshots/research.png)

| Jobs, scored with reasons | Events in Dublin and Berlin |
| --- | --- |
| ![Jobs list with scores and place filters](docs/screenshots/jobs.png) | ![Events list with city and date filters](docs/screenshots/events.png) |

| Dark mode, with the **+ place** chip | My places and starter packs |
| --- | --- |
| ![Research in dark mode](docs/screenshots/research-dark.png) | ![Settings, My places: add a place, starter packs, import and share](docs/screenshots/my-places.png) |

Screenshots are from a real install and show only public listings.

## Install

**Requirements.** An Apple Silicon Mac (M1 or later; Intel Macs are not supported) running macOS 13.5
or later. It was developed and tested on a MacBook Air (M1, 16 GB, macOS 27); the app has no hard
memory or disk minimum beyond what the app and your own files need. No account or server is involved.

Download the `.dmg` from the
[latest release](https://github.com/dbspin/total-submission/releases/latest), drag the app to
Applications and open it. The app is not signed with an Apple Developer ID, so macOS will refuse it the
first time: open System Settings, Privacy & Security, and click **Open Anyway** (or run
`xattr -dr com.apple.quarantine "/Applications/Total Submission.app"`). Only do this for a copy from
this repository's releases page. Installed copies look for a new release about once a week and tell
you quietly (turn it off in Settings → Updates); nothing installs until you choose it. The repository
is public, so updating needs no account or token. There is no menu-bar icon; **Open at Login**,
**Check for Updates…** and **Report a Problem…** are in the Total Submission menu.

To build it yourself you need Node 20+ and the Xcode Command Line Tools:

```sh
git clone https://github.com/dbspin/total-submission
cd total-submission && npm install
npm run build:mac-app    # writes dist/Total Submission.app and a .dmg
# or, for development:
npm run db:reset && npm run dev    # http://localhost:4317
```

`npm run db:reset` deletes the local database, so don't run it once you have real data.

## How it works

- **Stack:** Next.js (App Router) and React, SQLite through better-sqlite3 and Drizzle, Tailwind.
  A small Swift launcher wraps a bundled Node runtime and the server into a self-contained
  `.app`. Everything listens on `127.0.0.1:4317` only.
- **Deterministic first.** Each funder gets a small HTML adapter. Date parsing is explicit about
  timezone (`Europe/Dublin`) and lowers confidence when it guesses. A model is only a fallback for
  pages with no adapter, and only on a button press.
- **Local search:** SQLite FTS5 with porter stemming, kept in sync by triggers.
- **Polite to sources:** ETag and Last-Modified, one board at a time, per-host gaps, robots.txt checks,
  and listings that vanish are archived, not deleted.
- **Scheduler inside the app:** no cron. It asks every minute whether a job is overdue, so a laptop that
  slept through 06:00 catches up on wake.
- **One AI path, one ledger:** every call goes through one client that records real token cost and
  refuses to exceed the monthly cap.

Architecture, module contracts and the change history are in [docs/](docs/README.md); install options,
job scoring, and the rest of the long-form notes are in [docs/reference.md](docs/reference.md).

## Status

- **A hobby project** made by one person in spare time. It may change, break or stop being maintained
  at any time. Issues are welcome but there is no support promise. In the app, **?** then **Report a
  problem** opens a prefilled GitHub issue (app and macOS version only; you edit it and submit it
  yourself). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
- **Provided "as is"**, without warranty. Use it at your own risk.
- **Back up your data.** Export projects (Settings, Share) and copy the data folder somewhere else now
  and then. The nightly snapshots sit in the same folder as the database.
- **Listings can be wrong.** Deadlines, calls and jobs are gathered automatically and can be out of
  date or missing. Check the original before you rely on or apply to anything.
- **Other sites' rules:** the app reads public pages on your Mac, as you. You are responsible for
  respecting each site's terms. Not affiliated with FilmFreeway, Submittable, IMDb or any funder,
  festival, publisher or employer it lists.
- The events source parsing is live-tested only partly; some listings fail robots.txt and are skipped.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You can read, run and change it for any noncommercial purpose,
including personal use. Commercial use needs the owner's written permission. This is source-available,
not OSI open source. Third-party components keep their own licences. The full disclaimer is in
[DISCLAIMER.txt](DISCLAIMER.txt). Made by Gareth Stack ([garethstack.com](https://garethstack.com)), with help from Claude.
