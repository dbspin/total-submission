# Changelog

Newest first. Every commit that changes behaviour adds an entry here — the entry says **what changed,
why, and how it was checked**, so a future reader does not have to reverse-engineer intent from a diff.
Format loosely follows Keep a Changelog; dates are the commit dates.

Sections: `Added` · `Changed` · `Fixed` · `Removed` · `Verified`.

---

## 2026-12-20 · Project page: files add themselves, one box for sends

**Changed.**
- Choosing a file on a project or application adds it straight away; the Add button is gone. Pick the
  file kind first. Choosing a saved IMDb page does the same.
- Writing projects (novel, short stories, non-fiction book, poetry collection, poem) show no budget
  target. A stored amount is kept.
- Applications and Submissions on a project are one box. The stored data and sync format are unchanged.

**Added.**
- Projects cards and list show a paperclip for attached files and an hourglass for a submission or
  submitted application awaiting a reply.

**Fixed.**
- “Record a submission” did nothing: the form and the action disagreed on two field names.

**Verified.** Typecheck, production build, project smoke test, and the project page in a browser.

## 2026-12-20 · Optional AI help with applications, with any provider

**Why.** To draft answers from the person's own earlier text and catch problems before sending, using
whichever AI service they have a key for, without AI appearing for anyone who has none.

**Added.**
- Providers: Anthropic (direct, official SDK) and a custom OpenAI-compatible service (base URL, model, key),
  beside opencode and OpenRouter.
- **Draft with AI** on an answer box and **Check with AI** on an application. Each names where the text goes
  before anything is sent, and neither saves or submits by itself.
- An optional key entry at the end of first-run setup.

**Changed.**
- Every AI control, and its help text, is hidden until a key has been added. Before that, Settings shows one
  closed line to add a key.
- Each provider keeps its own base URL as well as its model, so a key is never sent to another's address.
- Calls with no reported price are estimated, so the monthly cap holds. A cap of 0 now stops all calls.

**Verified.** Typecheck, production build and `npm run smoke:ai` against a stand-in service. No real provider
was called.

## 2026-12-20 · macOS spell checking in text boxes

**Why.** Typos in a logline or synopsis went unmarked in the Mac app: its web view starts with spell
checking off.

**Added.**
- Red underlines as you type and suggestions on right-click, using the languages and dictionary set in macOS.
- **Edit → Spelling and Grammar**, to check a document or turn checking, grammar or auto-correction off.

**Changed.**
- Search, web and profile addresses, folder, time zone, currency symbol and cast and crew names are not
  spell checked.

**Verified.** In a test copy of the built Mac app with its own data folder, typing into logline and synopsis
drew the underlines and the right-click menu offered suggestions (`docs/screenshots/spell-check.png`).

## 2026-12-20 · Submittable “Completed” is not an acceptance

**Why.** A story showed as accepted when it had been rejected: its Submittable status was “completed”.

**Fixed.**
- “Completed” imports as rejected, not accepted, and a re-import never changes a status already recorded
  because of it.
- Outlets that differ only by a leading “The” or a trailing “Magazine” are matched, so a Submittable export
  does not add a second copy of a submission already recorded.

**Verified.** Typecheck, production build and the Submittable smoke test.

## 2026-12-20 · “Dormant” is now “Ready to Submit”

**Changed.**
- The project status shown as Dormant is now **Ready to Submit**, listed before Out on submission. The
  stored value is still `dormant`, so there is no migration, and older copies, sync and shared project
  files read it as before. A project that was Dormant now shows as Ready to Submit.
- Project cards and the project page heading use the same status names as the menu.

**Verified.** Typecheck, production build and the project smoke tests.

## 2026-12-20 · Header buttons no longer cut off

**Why.** In the Mac app's 1280px window the Notifications and Settings buttons ran off the right edge.

**Fixed.**
- The header stays on one row from 1180px: tighter section keys (channel numbers return from 1400px) and a
  search box that shrinks to fit. Narrower than that, the section keys drop to a second row.

**Verified.** Typecheck and production build; screenshots at 720, 1000, 1180, 1280 and 1440px.

## 2026-12-20 · Settings restyle, saving as you click, quieter notifications

**Why.** Settings looked unlike the rest of the app, choices were lost unless a Save button further down was
pressed, and Mac notifications arrived one by one with no way to turn them off.

**Changed.**
- Settings uses the app's own header, section headings and keys with lights, in both looks, light and dark.
  Four groups with shortcuts. The read-only AI summary card is folded into one AI card.
- Every choice saves when clicked; typed fields after a pause or on leaving them. Also on Focus → What Focus
  suggests. Buttons remain for adding, importing, API keys and the sync folder.
- From Settings, a profile change only carries through what changed, so ticking an art form no longer resets
  job locations or Focus choices.
- Mac notifications are **off by default** and are turned off once on existing installs (there was never a
  switch, so a stored "on" was nobody's choice). When on they are grouped: at most hourly, or once a day from 9am.
  The update notice from the Mac app follows the same switch.

**Fixed.**
- Switching AI provider no longer copies the old provider's model id to the new one.
- A setting that has not changed is no longer re-stamped, so it cannot override another Mac's edit in sync.

**Verified.** Typecheck, production build, smoke tests including new notification checks in `smoke:settings`, and
clicking through Settings on a throwaway data folder. `smoke:applications` needs harvested jobs and did not run.

---

## 2026-12-20 · Jobs and feed checks follow what you've switched on

**Why.** Producer roles kept showing with Development & production switched off: an arts-board advert scored 55 with no
category at all, above the threshold of 40.

**Changed.**
- A job is listed only if it fits a switched-on category, names no switched-off role in its title, and is in a chosen
  country (or is remote, with remote on). The list is shorter; "Every posting" still shows the rest. Starred jobs stay.
- Scheduled checks skip funding sources outside your art forms and countries, job boards outside your job countries
  (all of them if no category is on) and event listings outside your countries.
- Stored jobs are re-ranked when the app starts. Jobs page category keys show only switched-on categories.
  No setting is changed.

**Verified.** Typecheck, build, smoke tests including new checks in `smoke:settings`, and a re-ranking of a copy of a
real database.

---

## 2026-12-20 · Stage and Audio split, Fine art, radio and fine art funders

**Why.** Radio work and fine art had no proper home among projects, and Research had almost nothing for either.

**Changed.**
- Projects: the "Stage & audio" toggle is now two, **Stage** and **Audio**, plus a new **Fine art** category with formats
  Painting, Drawing / print, Sculpture, Photography, Installation, Artists' moving image and Mixed media.
  No stored project changes: the old format keys are untouched and there is no schema migration.
- New art-form tag `radio`, included in the Film, Writing, Theatre and Music focus areas. Radio projects now match on
  `radio` and `literature` (before: `tv` and `literature`).
- Sound & Vision source points at its real page. Existing installs are corrected unless the address was changed
  (`updateMovedSources` in `db/seed.ts`).

**Added.**
- Sources: HearSay, Whickers Podcast Pitch, NRW Audioförderung, Karl-Sczuka-Preis; Golden Fleece, Visual Artists
  Ireland, RHA Annual, Temple Bar Gallery + Studios; Stiftung Kunstfonds, Berlin Senate visual arts, Krull Stiftung,
  Künstlerhaus Bethanien, Akademie Schloss Solitude, Künstlerdorf Schöppingen. These are links, not scraped feeds.
- Six hand-checked calls (read 2026-12-20), with deadlines where the funder's page states one.

**Verified.** Typecheck, production build, smoke tests (`smoke:applications` needs harvested jobs and did not run),
and the Projects and Research pages on a throwaway data folder. Every new address loaded on 2026-12-20
(visualartists.ie refuses scripts, so it was opened in a browser).

---

## 2026-12-19 · A small celebration when you mark something submitted

**Why.** Sending things out is the hard part; it deserves a nod. Previewed as variant C ("tick burst and bell") and picked.

**Added.**
- A tick that draws itself and bursts into sparks in the section colours, with two soft glass-bell notes (G5 then D6).
  Sound is synthesised with WebAudio (no files or samples); the animation is Web Animations API. Works offline; uses the
  app's tokens, so calm, loud, light and dark all look right. `src/lib/celebrate.ts`.
- Plays only when you change a status form to Submitted yourself (`CelebrationHost` in the app shell listens for a real
  `submit`). Never on page load, sync, import or when it was already submitted.
- Settings → **Celebration**: Sound and Celebration switches, plus "Try it". Settings `ui.sound` / `ui.celebration`,
  default on, quiet, per computer (not synced). An older data folder without the keys gets the defaults.
- Reduce Motion: a calm fading tick, no drawing or sparks. Sound follows the system volume, so it is silent when muted.

**Verified.** `npm run smoke:celebration`, typecheck, and in a browser at localhost.

---

## 2026-12-19 · Header search works on Focus and Settings

**Why.** On Focus and Settings the header search silently searched Research, which was confusing.

**Changed.**
- Placeholder now reads "Search focus" / "Search settings". ⌘K unchanged; still no search across the whole app.
- Focus: `?q=` filters the queue by title, organisation, kind, notes, step and reasons. Matches are shown with the
  usual one-at-a-time card, "show me another" and the peek list, which keep the search. A banner shows the count and
  "Clear search".
- Settings: `SettingsFilter` hides every section (and empty group) that doesn't contain all the words, reading the
  rendered page including tooltips, so My places, Updates, Appearance, Money and dates, Sync, Backups and Sample data
  and any future section are covered. Matching sections open their collapsed parts.
- Search box resets when you change tab. Help updated.

**Verified.** Typecheck; in a browser at localhost, both looks and dark.

---

## 2026-12-19 · No menu-bar icon in the Mac app

**Why.** Now that Total Submission is a normal downloadable app with its own window, Dock icon and menus, the
extra icon in the menu bar duplicated them.

**Removed.** The menu-bar status item (running/stopped line, deadline counts, its own menu) in the .app.

**Changed.**
- Everything it offered that wasn't already in the app's menus moved there: **Open at Login** (ticked when on) and
  **Install Update (Build N)…** (only shown when a newer build is found) in the Total Submission menu, and
  **Restart Server** under File. Check for Updates…, Report a Problem…, Open Data Folder and Quit were already there.
- The update notification now says "Choose Install Update in the Total Submission menu."
- Closing the window still leaves the app, its server and the scheduled checks (job boards, deadlines, weekly update
  check) running, as in most Mac apps; Dock icon reopens the window, ⌘Q quits. Unchanged.
- The older LaunchAgent install (`npm run install:macos`) has no window or Dock icon, so it keeps its small
  menu-bar icon.
- Help (Mac app), Settings → Updates text, README and reference updated.

**Verified.** Needs a build on a Mac (`npm run build:mac-app`); the Swift was not compiled where it was written.

---

## 2026-12-19 · Events open in the app

**Why.** An event's title opened the listing's site in your browser, unlike jobs and schemes, which open a page
in the app with "Preview here" beside the original link.

**Changed.**
- Clicking an event title opens `/events/[id]`: when, where, price, kind, what raised or lowered its score, a Star
  button, **Preview here** (the existing `OriginalPreview`, text view or live page) and **Open original**.
  Works for events from My places feeds (RSS and iCalendar) too, with that place's name and time zone.
- The eye button on each row of the list still previews underneath the row.
- Link-only sources (Eventbrite and the like) are not stored as events, so they stay plain external links.
- Help (Events) rewritten for this.

**Not done.** Notes and "hide" on an event: events aren't synced and are re-read from listings, so a note or a hide
would need a new column and sync rules. Say if you want them.

**Verified.** Typecheck; in a browser at localhost with sample events, both looks.

---

## 2026-12-19 · Dark mode for calm and loud

**Why.** Asked for a dark mode in both looks that follows the OS by default, with a choice in Settings.

**Added.**
- Setting `ui.theme` (`system` default, `light`, `dark`; anything else reads as `system`), edited in
  Settings → **Appearance**. Not synced between computers (each Mac follows its own OS). Helpers in `src/lib/theme.ts`.
- A tiny inline script in `<head>` (`THEME_SCRIPT`) sets `data-mode` on `<html>` before first paint, follows
  `prefers-color-scheme` live and reacts to the setting changing. No white flash; the page background and
  `color-scheme` are set so form controls and scrollbars are dark too. Browser chrome colour has light/dark variants.
- Dark tokens in `globals.css` (`html[data-mode="dark"]`). Calm is a dark chassis. Loud keeps poster outlines
  and hard shadows via a new `--edge` token (light in dark). New tokens: `--color-on-signal` (text on signal colours),
  `--color-night` (black bars), `--color-mint-ink`, `--card-hi`.
- Inside solid signal-colour blocks (orange/yellow/green/pink/violet buttons, the loud header and poster bands)
  the ink tokens are put back to dark, so type there stays black.

**Changed.** A few hard-coded colours became tokens (`text-[#0b6b45]` → `text-mint-ink`, `bg-ink text-sun` → `bg-night text-sun`,
red delete hover → `danger`, disclaimer backdrop). Help topic "Calm or loud" and README mention dark mode.

## 2026-12-18 · US in setup, weekly update check, no GitHub token

**Why.** The first-run "where will you apply" step offered only IE, GB, DE, FR and GE. The repository is
public now, so the updater's token is needless. And updates must never reset anyone's choices.

**Added.**
- **United States** in the setup and Settings → Your profile (`PROFILE_COUNTRIES` in `src/lib/profile-options.ts`,
  the one list both read; adding a country is one line). No built-in US sources exist, so the note points to
  My places; no scrapers were added.
- **Weekly update check.** The Mac app checks GitHub's public releases at most once a week (last check kept per
  Mac), quietly: one notification and "Install update" in the menu bar, never an automatic install.
  Settings → **Updates** (`updates.auto_check`, default on, not synced) turns it off; the app reads it from
  `/api/health`. "Check for updates…" always works.
- `npm run smoke:settings`: plays an update on a throwaway database and checks that profile, My places and
  changed defaults survive, a new key gets its default, and no country code that has shipped disappears.
- Developer guide §10 step 5: new settings must be backwards compatible.

**Removed.** "Set GitHub token…" and its "private repository" text. No `Authorization` header is sent any more,
and on start the app deletes a token an older build left in the Keychain (`ie.totalsubmission.github`).

**Verified.** `npm run smoke:settings` and typecheck. The Swift launcher was edited on a machine without
Swift and has **not been compiled or run**: build it on a Mac (`npm run build:mac-app`) and try Check for updates
and the notification before releasing.

---

## 2026-12-18 · Report a problem and contributing docs

**Added:** a *Report a problem* button in the help panel and in the app and menu-bar menus. It opens a
new GitHub issue in the browser with the app version, build and macOS version in a short template,
and nothing else (no paths, projects or settings). Nothing is sent by the app. Also issue templates
(bug, feature, source or pack request), CONTRIBUTING.md, SECURITY.md and README links; help text updated.
The launcher passes the build and macOS version to the server (`TOTAL_SUBMISSION_BUILD`, `TOTAL_SUBMISSION_MACOS`).
**Verified:** typecheck, build; the Swift change is not compiled in this environment.

---

## 2026-12-18 · Money and dates for people outside Ireland

**Why.** Amounts were always shown with a euro sign and dates always in Irish style, so the app looked wrong
for someone in the UK or US.

**Added.** Settings → Money and dates: currency (from this computer, euro, pound, dollar or your own symbol)
and date order (from this computer, day first, month first). Used for budgets, fees, requested and awarded
totals, the Events price filter and price chips, deadlines, job and event dates. Event prices written with £ or $
are now read too. Amounts are only labelled, never converted; stored values and the calendar (.ics) feed are unchanged.
Code: `src/lib/locale.ts`, `src/server/format.ts`.

**Verified.** `npm run smoke:format`, `npm run events:check`, `npm run typecheck`, `next build`.

---

## 2026-12-18 · Starter packs: United States, Nordics, Benelux and France

**Why.** My places lets anyone add their own city, but starting from nothing is slow. Ready-made packs give
someone in the US or elsewhere in Europe a useful first set of funders and job links in one click.

**Added.**
- `packs/us-national.json`, `packs/europe-nordics.json`, `packs/europe-benelux-france.json`: real listings
  (links, and four public RSS feeds), no personal data. What was and wasn't checked is in `packs/README.md`.
- Settings → My places → **Add a starter pack**, and an optional tick-box at the end of first-run setup
  (the Where step). Both use `mergePlaces`, so they only add what is missing and never change existing places.
- `src/server/places/starter-packs.ts` bundles the JSON files into the app and reads them through `parsePack`.

**Verified.** `npx tsx scripts/places-smoke.ts`: each pack passes the gate with nothing dropped, importing twice
adds nothing, and removing the places restores the list. Addresses were opened in a browser on 18 Dec 2026.
The feeds have not been run through the app itself.

---

## 2026-12-18 · My places: your own cities and regions

**Why.** The app covered Ireland, the UK, Germany and Georgia, and nothing else. The aim is that someone in
the US or elsewhere in Europe can use it too, without the app growing a scraper per city.

**Added.**
- Settings → **My places**: a name, country, optional time zone and search words, plus links of four kinds
  (jobs, funding, training, events), each with an optional RSS/Atom/iCal feed. Stored as one setting,
  `places.list` (JSON); settings starting `places.` sync between Macs. Never in the repository.
- Each link becomes a row in `sources` (`place:<place>:<link>`), kept in step by `syncPlaceSources`
  (`src/server/places/store.ts`, run on boot, save and import). No feed: a manual link (`adapter_key` null).
  With a feed: adapters `place_feed` (funding/training), `place_feed_jobs`, `place_feed_events`
  (`src/server/feeds/`). One reader for RSS/Atom (`feeds/feed.ts`); iCal reuses the events parser. All three
  check robots.txt, use conditional GET and the 1 s per-host pacing; a body that isn't a feed is an error.
- Failure flagging: the link shows **failing** in Settings with the error, and the first failure after a good
  run raises one notification (`places/health.ts`), for jobs, funding and events.
- Filters: **My places** keys in Research (with the feed's latest items, since feeds have no closing dates),
  place and country keys in Jobs, city keys in Events. Place sources are always shown whatever the profile's
  country ticks say. Profile and first-run country lists are built-in plus the countries of your places.
- Packs: export (`/api/places/export`) and import of a small JSON file; `packs/` folder with a README for
  contributors and a clearly labelled example pack. Import is merge-only and idempotent.

**Changed.** `JobCountry` and `EventCity` are now plain strings (built-ins stay `IE/GB/DE/GE`,
`dublin/berlin`; places use their ISO code and slug). Funding adapters receive the source's config as a second
argument. Event time zones come from the source's config before the built-in city table.

**Safety.** Every address from a form or a pack passes `cleanPlace`: http(s) only, no credentials, and
`localhost`/LAN/private addresses are refused, so a pack from a stranger can't point the app at the
person's own machine. Lengths are capped and unknown fields are dropped. A pack is data, never code.

**Not covered.** Sites with no feed (custom parsing), deadlines from feeds, per-site scrapers. Those stay
links. RSS event items have no event date, so they appear under Everything.

**Verified.** `npm run smoke:places` (cleaning, packs, sources, RSS/Atom/iCal through all three pipelines,
robots refusal, failure and recovery, one notification, removal); `npm run typecheck`; `npm run smoke`,
`smoke:sync`, `smoke:share`; pages checked in a browser. Not tested against live sites (the build sandbox
can't reach them): use **Check** on a link.

---

## 2026-12-18 · Status and disclaimer (as is, hobby project, back up your data)

**Why.** Before sharing the app more widely, say plainly that it is a hobby project, provided as is and
at the user's own risk, that data should be backed up, that listings can be wrong, and that the maker is
not affiliated with the sites it reads from or imports.

**Added**
- `DISCLAIMER.txt` (repo root): the plain-words text. Copied into the disk image as "Read me first -
  status and disclaimer.txt" and appended to every release's notes by `scripts/release-mac.sh`.
- README "Status and disclaimer" box at the top.
- In the app (`src/lib/disclaimer.ts`): a first-run notice shown once until "I understand" is pressed
  (stored as setting `disclaimer.acknowledged`, per Mac, not synced), Settings → Status and disclaimer,
  and Help → About.

**Not done.** The repository has no LICENSE file, so the text does not name a licence.

**Verified.** Type check; first-run notice shows once, then not again; Settings and Help → About render.

---

## 2026-12-18 · Sync carries notes, answers, files, starred jobs and preferences

**Why.** Sync covered projects, submissions and applications only, so a second Mac had none of the
person's notes, answer bank, attached files, starred jobs or preferences. Syncing the whole database
file through iCloud was ruled out: two Macs writing one SQLite file can corrupt it.

**Added**
- Sync format version 2: `research_notes`, `answer_bank` and `files` join the synced tables (same merge:
  newest edit wins, deletions win unless edited later, first-contact matching by natural key: note
  title + day, answer key + language, file owner + title + hash).
- Attached file contents go to `<sync folder>/files/<sha256>`; the other Mac copies them in after
  checking the hash, never overwriting, and a file deleted on one Mac is removed on the other.
  Checklist attachments now arrive too (before, each Mac kept its own link).
- Jobs you starred or archived, and the funding calls and adverts that notes point at.
- Preferences from an allow-list only (jobs, events, profile, focus, look, reminders). API keys, the AI
  address, the sync folder itself and per-Mac bookkeeping stay put.

**Changed.** Settings text, Help → Using two Macs and the README describe what travels now. Un-starring a
job does not travel yet. Both Macs must run this version (older ones say "update this one").

**Verified.** `npm run smoke:sync` (two simulated Macs, invented data): notes with their funding call,
answer slot made on both Macs becomes one, file bytes and checklist attachment arrive in the other Mac's own
folder, starred job travels and an ordinary scraped one does not, preferences travel and the AI address
and bookkeeping do not, edits both ways, deletion removes the file and its bytes; `tsc --noEmit`.

---
## 2026-12-17 · Residencies through the same importer

### Changed
- `scripts/import-festival-strategy.ts` takes other plans with `--file`: sources and calls may set
  `kind` (default `festival`), a call may set `closes_time` ("HH:MM" Dublin, default 23:59), `links`
  and `verdicts` are optional, the manifest's `label` names the plan in each row's text, and the pinned
  note may set its own `id` and `tags`. A residency plan uses `kind: "residency"`. The manifest stays in
  `<data dir>/imports/`, never in the repo.

### Verified
- `npm run typecheck`; a residency manifest imported (dry run, real run, second run adds no sources and
  updates the same rows); the festival manifest still dry-runs with the same counts; `/research` lists the
  new calls and the pinned note.

## 2026-12-18 · Film details from FilmFreeway

**Why.** Films imported from FilmFreeway had only a placeholder synopsis ("FilmFreeway filmography: Short. Year: 2025…").
FilmFreeway's submissions export (checked: Festival, Project Title, Tracking Number, dates, statuses, Category Name only)
holds no synopsis, logline, genre or runtime; those are on each film's project page.

**Added**
- Settings → Import reads a saved FilmFreeway project page (.html, File → Save Page As): synopsis, logline (first sentence),
  year, runtime, genres and director statement fill the matching project (`src/server/imports/filmfreeway-pages.ts`).
- Sheets with Synopsis, Logline, Genre, Year or Runtime columns fill the same fields.
- **One click:** Settings → Import → "Fetch film details" takes the person's public FilmFreeway profile address, reads the films the
  profile lists (their page addresses come from the profile; guessing from titles failed in a check) and fills each project.
  Only filmfreeway.com is contacted, one page at a time. Untested against the live site from the app itself (it may block non-browser requests).
- Only blank details and the old "FilmFreeway filmography:" placeholder are filled; the person's own text is kept.
  Re-importing never duplicates projects or submissions.

**Verified.** `npm run smoke:filmfreeway` (page parsing, placeholder fill, own words kept, re-import, sheet columns); `tsc --noEmit`.

---

## 2026-12-17 · In-app help and tooltips

### Added
- A **?** key in the header (and the **?** key on the keyboard, outside text fields) opens a help
  panel that slides in from the right. It opens on the topic for the current page and has keys for
  every other topic: start here, each section, search and inbox, imports (with the Submittable
  steps), sync, calm/loud, settings and the Mac app's shortcuts. Escape or a click outside closes it.
  The words live in `src/components/help-content.ts`; change a topic there when its feature changes.
- Tooltips: one shared `TooltipLayer` in the app shell shows a styled label for any element with
  `data-tip="…"`, on hover (after 350 ms) or keyboard focus, never clipped by a card. Black in the
  calm look, a yellow sticker in the loud look. Tips added to the header, the nav keys (with their
  ⌘ shortcut), Focus actions and sprint timer, Research, Jobs, Apply, Projects, Events, files,
  previews and the Settings sync/backup/import buttons.

### Changed
- Existing `title=` hints moved to `data-tip`. Any `title` left on an element is picked up by the
  layer on first hover, so the browser's slow grey tooltip no longer shows (iframes are left alone).
- The footer says "press ? for help".

### Verified
- `npm run typecheck`. In headless Chromium against a fresh database: ? opens the panel on the
  page's topic, topic keys switch, Escape and a backdrop click close it, tooltips show on the nav
  keys and Calendar, both looks, and a 420px-wide window; no console errors.

## 2026-12-17 · Training and mentoring

### Added
- Source and opportunity kind `training`, shown as "Training & mentoring": a filter chip under
  Research → Sources and a **Training & mentoring** view beside Deadlines, which lists every training
  call that has not closed, dated or not, with its cost, start date and venue in the row.
- `scrapers/screen-skills.ts` (`screen_skills`): reads Screen Skills Ireland's
  `/skills-opportunities` list, then the page of each course that has not started yet (at most 25,
  1.1 s apart) for its application deadline, cost, venue and participant profile, then the Screen
  Mentoring Scheme page for that year's deadline. A course with no published deadline uses its start
  date at 09:00, confidence 0.5, and says so in `deadline_note`. Undated cards are skipped: on the
  live page they are finished programmes from earlier years.
- Eight `training` sources: Screen Skills Ireland (automated), Irish Writers Centre, Poetry Ireland
  Introductions / Céadlínte, Writers Guild of Ireland, Screen Directors Guild of Ireland, Women in
  Film & Television Ireland, Cultural & Creative Industries Skillnet, Kerry College's Content
  Development for Film & TV.
- `SEED_OPPORTUNITIES`: hand-checked calls with no scraper, inserted once by id so a binned row stays
  binned. Irish Writers Centre National Mentoring Programme 2027 (closes 29 Dec 2026; the page gives
  both 4pm and 5pm, so 4pm is stored at confidence 0.7), Poetry Ireland Introductions 2027 (not out
  yet) and the NTA Film & TV Shadowing Database (rolling).
- `scripts/training-check.ts` (`npm run training:check`): offline checks against HTML trimmed from
  the live pages on 17 Dec 2026.

### Notes
- screenireland.ie's robots.txt disallows only `/video/`, `/bursary/` and `/funding/ajax/`.
- The Screen Ireland Bursary Awards (up to €5,000 for training abroad) already come in through the
  `screen_ireland` funding adapter, so they are not repeated here.
- The cloud sandbox cannot reach screenireland.ie; the page structure was read in a browser on the
  person's Mac. Live check: `npx tsx scripts/scrape-dry.ts screen_skills`.

### Verified
- `npm run training:check` (12 checks), `npm run typecheck`, `npm run smoke`; a fresh database seeds
  8 training sources and the three hand-checked calls.

---

## 2026-12-17 · Calm/loud switch is back

### Added
- **The calm/loud slide switch in the header is back.** It flips the whole app between the loud
  poster look and the calm "field" hardware look, and the choice is saved as the `ui.look` setting
  (`setLookAction`). The layout puts `data-look` on `<html>`; the loud styles stay in the `LOUD` block
  of `globals.css`, layered over the hardware base, so calm is simply that block switched off.
- Loud stays the default when nothing is saved. The browser/window bar colour follows the look.

---

## 2026-12-17 · Festival strategy 2027

### Added
- `scripts/import-festival-strategy.ts` (`npm run import:festivals`) reads
  `<data dir>/imports/festival-strategy.json` by default (`--file` picks another). The manifest is
  personal data, so it stays in the data folder and never in the repo (`scripts/imports/` is
  gitignored). It is kept out of the Documents `Imports/` folder, where Settings would list it as an
  unrecognised file. It adds 10 festival sources, 11 festival calls as
  `opportunities` (kind `festival`), 17 film-to-festival links with a 1–5 fit score and a rationale,
  a verdict note per film (push, reroute, re-cut or retire) and one pinned "Festival strategy 2027" note.
- The project page shows each link's fit and rationale under "Fits these schemes", and a Notes card
  for notes attached to the project.

### Changed
- `linkedOpportunities` also returns `rationale`. New query `notesForProject`.

### Notes
- Deadlines come from each festival's FilmFreeway page as of 17 Dec 2026. Calls with no published
  date for the next edition keep `closes_at` empty, confidence 0.3–0.5, and last cycle's dates in
  `deadline_note`, following "no speculative deadlines".
- Every row has a fixed id (`fest-…`), so re-running updates in place.

---

## Unreleased

### Changed
- **Releases are built on your own Mac.** `npm run release:mac` (`scripts/release-mac.sh`)
  checks the copy matches GitHub's `master`, numbers the release one past the highest
  `build-<N>`, builds for Apple Silicon and publishes it with `gh`. The `mac-app.yml` workflow no
  longer runs on pushes or pull requests (manual only, optional publish), and the Intel build is
  gone, to stay inside the free GitHub Actions minutes.
- **Projects: published work sits at the bottom.** `projectOverview()` now orders by "is it
  published" first, then by applications and last update, so work still in play stays on top.
  Checked: on 86 projects, all 32 published ones come after the other 54.

### Added
- **Projects: the stage tiles are filters.** Clicking a tile (Development, Published, …) shows only
  that stage (`/projects?stage=<value>`); clicking it again, or "Show all", clears it. The chosen
  tile lights up. Checked in the app with the draft-complete filter (42 rows).
- **Daily "your one thing today" reminder.** Once a day, at a time set on the Focus page (default
  09:30; can be switched off), the top Focus suggestion goes to the inbox and raises a Mac banner,
  e.g. "Write: Artistic statement (500 words) · Writers' residency… 23 days left." A new scheduler
  job, `focus-nudge`, checks every ten minutes and sends at most once a day, so a Mac asleep at the
  set time gets it on waking. Each Mac sends its own, since settings do not sync.
  - Why: the person asked for a nudge so the one thing finds them, not the other way round.
  - Verified: `npm run smoke:focus` (not before the time, once after it, again next day, off),
    `npm run typecheck`, `npm run build`, and on the production server: the reminder appeared in
    the inbox, and the time saved from the Focus page.
- **Focus mode: one thing at a time.** A new first tab, and now the home page, that shows a single
  suggestion with one small next step instead of lists. Candidates are applications already under
  way (their next unticked checklist item, or "send it"), open calls nobody has decided on ("is this
  one for you?"), and festivals, residencies and publishers with no deadline on file ("find their
  next deadline", with a date box that files the call). They are ranked by how soon they close, with
  a lift for festivals, residencies and writing calls and a bigger one for work already started;
  each card says why it was chosen. Buttons: do the step (tick it, start it, mark it sent, save the
  date), "not now" (tomorrow, 3 days, a week), "not for me" (bins a call, withdraws an application,
  skips a source for four months; all reversible), and "show me another". A 5/15/25-minute sprint
  timer sits on the card and shows in the window title. A "moved today" counter counts steps done.
  What Focus suggests can be narrowed on the page (`focus.kinds`). New table `focus_log`
  (migration `0007_focus.sql`). The Mac app opens on Focus, and ⌘1–6 now start with it.
  - Why: the person wants opportunities, especially festival, residency and writing submissions,
    handed to them one at a time as action items, because long lists are hard to act on with ADHD.
  - Verified: `npm run smoke:focus` (ordering, closed calls dropped, snooze and return, start, tick
    every item, send, deadline filing, dismiss, kinds filter), `npm run typecheck`, `npm run build`,
    and the page driven in Chromium on the dev server with sample calls (tick, snooze, show another,
    save a festival deadline, start it, sprint timer). The Swift menu change was not compiled here.
- **The Mac app has its own window.** It no longer opens the browser: the app shows the local
  server in a WKWebView window with a Dock icon, an app icon (`launcher/AppIcon.png`, turned into
  `AppIcon.icns` at build time) and normal Mac menus (Edit for copy and paste, View for reload and
  zoom, Go with ⌘1–5 for the sections and ⌘[ / ⌘] for back and forward, ⌘, for Settings).
  Downloads (submission packs, files) save to ~/Downloads and are shown in Finder; file inputs
  open the Mac file picker; `alert`/`confirm`/`prompt` become sheets; links to other sites,
  `mailto:` and `webcal:` open in their own apps. Closing the window keeps the server and menu-bar
  item running; ⌘Q stops everything. The LaunchAgent install still uses the browser.
  - Why: the person wants a standalone app, not a browser tab.

### Changed
- **Personal data moved out of the code.** The project and submission lists, the generators built
  around the person's spreadsheet, and the file importer's name prefix and aliases are gone from the
  repository. They now live in the person's own documents folder, `~/Documents/Total Submission`,
  which the app creates on first run with an `Imports/` folder and a README.
  - Why: the repository should hold the app, not one writer's records, so it can be shared or made
    public without exposing them.
  - Settings → "Import from your documents" imports every JSON list in `Imports/`; repeat imports skip
    what is already there. `npm run import:projects` does the same from a terminal (it now covers
    submissions too, so `import:submissions` is gone). The file importer reads
    `Imports/file-aliases.json`.
  - Personal names and titles were also removed from the developer guide and older changelog entries.
    **They remain in git history**; only rewriting history or a fresh repository removes them.
  - Checked with `npm run typecheck`, `npm run build`, a dry run and a real import of the former lists
    from a test documents folder (all projects and submissions created, a second run adds nothing), the
    file importer matching through `file-aliases.json`, and the Settings card in a browser.

### Added
- **The Mac app updates itself from GitHub.** Each push to `master` now publishes a release tagged
  `build-<run number>` carrying a `.zip` and `.dmg` per architecture; the build number becomes the
  app's `CFBundleVersion`. The app looks for a newer release 30 s after launch and every 6 h, offers
  *Install update (build N)…* in the menu bar, and has *Check for updates…* and *Set GitHub
  token…*. Installing downloads the zip for its architecture, checks the bundle id, build number
  and code signature, stops the server, and a small script swaps the app in place once it quits
  (the old copy is kept until the new one is in) and reopens it. The repository is private, so a
  read-only fine-grained token is kept in the login Keychain through `/usr/bin/security`, the same
  way as the server's secrets, which keeps it readable after an update without a Keychain prompt.
  The token is not sent on the redirect to GitHub's download storage.
  - Why: the person wants new versions without reinstalling.
- **Events tab (05, pink): things to do in Dublin and Berlin.** A new `events` table (migration
  `0006_events`, which also holds the score columns below) filled twice a day by the `events` scheduler job from seven listings:
  Dublin City Council events, Dublin.ie What's On, the Dublin Event Guide (free events), Culture
  Club via Ticketsolve's public `shows.xml`, Dublin Castle's iCal feed, berlin.de's English
  weekend tips and month pages, and Arena Berlin's iCal feed. Eventbrite is linked, never read:
  its terms forbid automated access. visitBerlin was left out because its robots.txt disallows
  its event pages.
  - robots.txt is now checked before every listing fetch (`scrapers/robots.ts`, RFC 9309).
  - The page filters by city, date window, kind and free, groups by day, and puts runs already
    under way (markets, exhibitions) in an "on now" block. Rows open the event's own page.
  - Event listings are excluded from Research's source directory and from the funding refresh.
- **Events picks: fine art, underground, free and cheap.** Every event gets a 0–100 score
  (`events/score.ts`): art kind and words (opening, gallery, installation, project space…), underground
  words (DIY, experimental, noise, collective, zine…), free or under the price ceiling, and
  art-focused listings lift it; arenas, musicals, tributes and tourist fare sink it. The tab opens on
  **Picks** (score ≥ `events.min_score`), with **Every event** one click away, a score readout with
  its reasons on hover, the price, and a "free or under €15" chip. Columns live in migration `0006_events`.
  - Settings → Events: hide whole kinds (family and markets/festive hidden by default), the pick
    threshold, the cheap ceiling, boost words and mute words. Saving re-scores and re-classifies.
  - Four art listings added: Project Arts Centre and Temple Bar Gallery + Studios (new `cards`
    adapter, configured by a link pattern), INDEX Berlin's openings and events, ART@Berlin's
    exhibition feed. ArtRabbit, Visual Artists Ireland (both forbid reuse or data mining in their
    terms), Resident Advisor, Nialler9 and Berlin Gig Guide are links only.
- Verified: `npm run typecheck`, `npm run events:check` (26 offline parser and scoring checks against
  fixtures shaped like each site), `npm run build`, and the page on the dev server with sample rows.
  **Not yet verified against the live sites:** the build environment could not reach them. Run
  `npm run events:dry -- all` once to confirm each parser, especially the four HTML ones.
- **Sync between computers.** Settings → "Sync between computers" takes a shared folder (iCloud Drive
  by default, or Dropbox, Syncthing, a network share). Each Mac writes one file there and merges the
  others' every five minutes, so projects, writing submissions, applications and their checklists
  stay the same on every Mac. The later edit wins; deletions travel; an application brings a copy of
  its funding call or job advert. The same project created separately on two Macs is matched by title
  rather than doubled. Files, notes, job lists, answers and settings stay per machine.
  - Why: the app runs on more than one Mac, and moving the whole data folder only works one way.
  - New tables `sync_tombstones` and `sync_aliases`, a new `application_requirements.updated_at`
    (backfilled from `created_at`), triggers that keep `updated_at` current and record deletions,
    a `sync` scheduler job, and `npm run smoke:sync`.
  - Checked with `npm run typecheck`, `npm run smoke:sync` (12 checks across two simulated Macs:
    first contact, the same project on both, edits both ways, deletions, later edit wins, application
    with its call and checklist), `smoke:projects`, `npm run build`, and the Settings page in a
    browser turning sync on and writing its file.
- **Self-contained Mac app.** `npm run build:mac-app` (`scripts/build-macos-app.sh`) builds
  `dist/Total Submission.app` and a `.dmg`. The bundle carries the official Node binary (same
  version that compiled `better-sqlite3`, checksum-verified), the standalone Next server and the
  migrations, so the target Mac needs no Node or Xcode. `launcher/MenuBar.swift` now has an app
  mode: inside the bundle it starts, supervises (restart on crash, give up after 5 in 2 min) and
  stops the server, adopts a server left from an earlier launch, and offers *Open at login*
  (`SMAppService`). Outside a bundle it behaves exactly as before for the LaunchAgent install.
  Signed ad hoc by default; `SIGN_IDENTITY` / `NOTARY_PROFILE` sign and notarize.
  `.github/workflows/mac-app.yml` builds it for Apple Silicon and Intel and keeps the disk images.
  - Verified: the build script starts the bundled server and checks `/api/health`; the workflow
    then opens the .app itself and waits for its server. The standalone server was also checked
    on Linux with a fresh data folder (migrations and seed ran, health reported healthy).

### Changed
- **New look: "field unit".** The app is dressed as a small piece of desk hardware: light-grey
  chassis with a dot grid, off-white panels, black print, and signal colours (orange, cobalt, yellow,
  green) used only for keys, LEDs and status. Labels are monospace; headlines are a heavy grotesk.
  - Theme tokens in `globals.css` keep their old names, so every page picked up the new palette;
    `--color-accent-ink` is a darker orange for text, and orange keys carry black text for contrast.
  - Nav is a row of numbered keys with an LED per section (research orange, projects cobalt, jobs
    yellow, apply green); page eyebrows light up in the same colour via `data-section`.
  - Bordered and orange buttons get key travel (hard bottom edge, press-down on click) from base
    CSS; new utilities `eyebrow`, `led`, `readout` and `meter`/`meter-fill` (segmented level bar).
  - Score badges, stage counts, Apply outcomes and AI spend are mono readouts; Apply columns have
    status LEDs; a footer strip replaces the bare page end.
- Checked with `npm run typecheck` and screenshots of every tab and detail page at 1400 px and
  1024 px. No behaviour, query or action changed.

### Added
- **The "loud" look, now the only one.** Tried for a while as an option behind a calm/loud switch;
  the loud version was chosen, so the switch is gone and the layout always sets
  `data-look="loud"` on `<html>`. It's the same markup turned into a graphic poster: an orange header bar, a page header block in each section's
  colour with a huge lowercase headline and a striped disc, black outlines and hard offset shadows on
  every card, chips and active keys in solid colour, black table heads, and a scrolling tape above
  the footer (static under reduced motion). It is the `LOUD` block of `globals.css`, layered over
  the hardware base above it.

---

## 2026-11-11 · Festival submissions and results from FilmFreeway (`467a18d`)

_Personal details in this and the next three entries were removed on 2026-12-13, when the person's own
lists moved out of the repository (see Unreleased)._

### Added
- A generator that reads the FilmFreeway submissions export (`SpreadsheetML .xls`, not legacy BIFF)
  and writes a submissions list in the same JSON shape as the writing submissions.
- Festival submissions imported with their results. Each row carries the festival, the category, the
  tracking number, the event dates and the expected notification date in its notes.
- Verdicts are preserved verbatim in `response`: "Selected", "Finalist", "Semi-Finalist",
  "Honorable Mention", "Not Selected".

### Fixed
- **Correlated subqueries always returned 0.** Drizzle rendered `${projects.id}` as a bare `"id"` inside
  `(select count(*) from … where … = ${projects.id})`, which SQLite resolved against the *inner* table
  (`s.project_id = s.id`). The Projects overview's Applications/Submitted/Schemes columns and the Apply
  board's checklist counts had been silently wrong. Fixed by naming the outer table literally
  (`= projects.id`, `= applications.id`, `= sources.id`).

### Changed
- Two axes on the export (Submission Status, Judging Status) collapse into the app's single status:
  Withdrawn (either) → withdrawn, Incomplete → withdrawn, Selected/Finalist/Semi/Honorable Mention →
  accepted, Not Selected → rejected, else sent.
- "Notification Date" is the *expected* notification date, so it stays in notes and never becomes
  `responded_at` — no invented response dates.

### Not done
- The export has no entry fees, so `fee_cents` stays empty for festival rows.

### Verified
- Re-running the import adds 0 rows (idempotent). Typecheck clean, installed and healthy on `:4317`.

---

## 2026-11-11 · Source files attached to their projects (`fd062b4`)

### Added
- `scripts/import-project-files.ts` (+ `npm run import:files`): scans a folder of writing, groups files
  by a cleaned filename, picks the **newest modification time** per piece (editable format wins a tie:
  docx > doc > odt > rtf > md > txt > pdf), maps the piece to a project, and stores the bytes through
  `saveBytes` so sha256 and versions are recorded.
- Matching uses an alias map, then a prefix rule, then edit distance ≤ 2. When two filenames resolve to
  one project, only the newest is attached.

### Not done
- Files with no matching project are reported rather than guessed. Older versions stay on disk and are
  not uploaded; the report lists what each choice superseded. Recency beats format.

### Verified
- An attached file downloads intact from `/api/files/<id>`; `npm run typecheck` clean; re-running is
  idempotent (same sha256 is skipped).

---

## 2026-11-11 · One project per work, repeatable submissions, films (`f4429d7`)

### Added
- **`project_submissions`** — a new table for *sends*, not applications. A project can be submitted any
  number of times (outlet, kind: publication/competition/funding/festival/agent/broadcaster, status:
  sent/accepted/rejected/withdrawn/no response, sent date, response date, fee, response, link, notes).
  Deliberate contrast with `applications`, which stays one row per funding round with a checklist.
- Project detail now lists submissions with counts (sent / accepted / declined / awaiting), a delete
  button and a "Record a submission" form. Projects overview gained a Submissions column.
- Project formats **radio**, **poem** and **experimental**; the create/edit selects and the detail page
  offer them. `FORMAT_DISCIPLINES` maps them for scheme suggestions.
- A submissions importer, idempotent on (project, outlet, status, date), and a generator that builds the
  project and submission lists from the person's spreadsheet.

### Changed
- **Every story and poem is its own project**, tagged with its collection. **Works are split by
  medium** (a film and its radio version are two projects).

### Not done
- Rows that did not match a project are skipped and listed. Funding rows are imported as submission
  *history* (kind `funding`), not as `applications`.

### Verified
- Typecheck and production build clean; installed app healthy on `:4317`.

---

## 2026-11-11 · Projects seeded from the writing record (`56cd741`)

### Added
- `scripts/import-projects.ts`: a re-runnable importer for a JSON list of projects (`--dry`,
  prefix-aware duplicate skipping, `TOTAL_SUBMISSION_DATA_DIR` support).
- `ProjectInput` now accepts `disciplines`, `tags` and `status`, and `createProject` persists them, so
  imported projects feed the scheme-suggestion scoring instead of arriving bare.
- `src/server/projects/constants.ts` owns the format and stage lists; `actions.ts` imports them.

### Changed
- Project creation in `actions.ts` validates against the shared lists rather than private copies.

### Verified
- `npm run typecheck` and `npm run build` clean; installed app healthy on `:4317`.

---

## 2026-11-10 · UI pass 2 — jobs follow the categories, keys in Settings (`ef2ebf9`)

### Added
- **Place chips in Jobs**: Dublin, Berlin, London, Tbilisi, each with the count it would show. A chip
  sets its country as well, so `country` and `city` cannot contradict each other. Chips stay visible at
  zero — an empty Berlin is an answer, not a missing button.
- **"Every posting" chip** that reveals below-threshold rows; the default list is now the matched view.
- **Per-provider API keys in Settings** with masked preview (`sk-…4e2a`), keychain/env source, Save and
  Remove. Backed by `setSecret` / `deleteSecret` in `secrets.ts`.
- `jobCityCounts()` and a `city` filter (`LIKE %city%`, case-insensitive) in `queries.ts`.
- Per-provider model ids (`llm.model_opencode`, `llm.model_openrouter`), seeded with
  `onConflictDoNothing` so existing installs gain them without losing a saved model.
- Video vocabulary in the Camera category: videographer, videography, video production/producer/
  journalist, videograf, videoproduktion.

### Changed
- **Categories decide what is listed.** `listJobs()` applies `jobs.min_score` by default; previously it
  only did so when the user pressed "Matched only", which is why 38 irrelevant Berlin ads rendered.
- **A general board must match in the title.** Body-text hits were accepting "n8n" ads on the word
  "editor". Specialist (arts) boards keep the benefit of the doubt and still score from the board.
- **A general board's advert that matches no category is not stored** (`jobs/run.ts`); it still counts
  as fetched, and old copies fall out through the existing unseen→archive rule.
- Berlin's Germany feed is now genuinely empty rather than padded: 38 stored → 0.

### Fixed
- `rescoreAllJobs()` was blind to descriptions — it passed `descriptionMd` where `scoreJob` reads
  `description`, so re-scoring silently zeroed body-based matches.
- A forced board run re-sent the stored `ETag`, received an empty `304`, and reported "not JSON";
  forced runs now fetch unconditionally.
- The first cut of the title gate also stripped the arts-board prior (every specialist listing fell to
  0). Corrected before shipping.

### Verified
- Typecheck + build clean; installed app healthy on :4317.
- Germany view shows "No postings in your categories right now"; default list 42 rows.
- `Videographer (m/f/d)` → 70 (`camera`); `SAP Advanced Business Application Programming Developer` → 0.
- Key write/read/clear exercised through the service functions the buttons call; provider switch keeps
  each model. Not clicked through in a browser (curl + direct calls only).

---

## 2026-11-10 · UI pass 1 — binning, council sources, projects, board filters (`bc5e695`, docs `cdbc77a`)

### Added
- **Bin/Restore for deadlines**: `binOpportunityAction` / `unbinOpportunityAction`, a "Binned (n)" view,
  and `archived = false` filters in the radar, ICS feed and reminder sweep.
- 16 new funding organisations (Kildare, Wicklow, Laois, Offaly, Creative Heartlands, ENGINE Shorts,
  Deascéal, DLR, South Dublin, Clones Film Festival, TG4, Screen Wexford, National Talent Academies,
  Ardán/RTÉ, Film Mayo, Galway Film Centre). Amounts and cycles from the user's list; dates marked
  **unverified** rather than guessed.
- Projects overview table (project, format, stage, applications, submitted, schemes).
- Shared writing-friendly stage vocabulary shared by projects and ideas.
- Notification rows now link to internal routes and open in a new tab.

### Changed
- Manual capture form ("Manually Add funding source") moved to the bottom of Research.
- Arbeitnow narrowed to Berlin + English by board config; jobs.ge gated to arts/lecturing.
- Settings: Editorial & content category removed; Camera/Post/Sound added; provider choice (opencode or
  OpenRouter) with base-URL override.

### Fixed
- `upcomingDeadlines()` ignored `archived`, so binned deadlines stayed in the radar (5 → 4 verified).
- Arts gate matched substrings: "department" contains "art", letting a pharma marketing job through.
  Latin terms now use word boundaries; Georgian terms match by stem.
- `VACUUM INTO` cannot overwrite, so backups are timestamped per run.

### Verified
- Bin round-trip (5 → 4 live, 1 binned, restored), radar exclusion, ICS/sweep exclusion.
- All six tabs render 200 with no error marker; installed build checked.

---

## 2026-11-10 · M5 — AI client, cost ledger, capture, backup UI (`7b8725d`)

### Added
- `src/server/llm/client.ts`: one `callJson()` for every model call, with provider/model resolution,
  JSON-schema response format, `usage`-based cost capture and a monthly cap.
- `llm_runs` ledger plus the Settings spend panel (month, calls, per-feature cost, last error).
- URL capture (`opportunities/capture.ts`): fetch → hash cache → model → validated opportunity.
- Application outcomes analytics (`applicationAnalytics`) and the submission-pack ZIP export.
- Manual **Back up now** in Settings, and the nightly `VACUUM INTO` job.

### Changed
- Secrets moved to the macOS keychain with env fallback; nothing sensitive in SQLite.
- Backups are timestamped (`app-YYYY-MM-DD-HHMM.db`), because `VACUUM INTO` refuses to overwrite.

### Verified
- A refused call (no key) returns `no_key`, writes **no** ledger row, and the spend panel stays at $0.00.
- Backup button produced a new file; UI lists it.
- *Note:* the commit subject mentions "gap checks"; what shipped is checklist progress per requirement.
  There is no separate gap-analysis feature — do not document one as existing.

---

## 2026-11-10 · M3 — apply board, answer bank, pack export (`bf81d10`)

### Added
- Kanban board over `applications` with five columns (Draft · Gathering docs · Ready · Submitted ·
  Decided) covering the finer statuses, and per-column counts.
- Answer bank keyed by variant (bio, CV profile, synopsis, writer statement, project description, cover
  letter, other) and language (English, Gaeilge), with **insert into field**.
- `submission_snapshots`: a frozen manifest of requirements + files at submission time.

### Verified
- `npm run smoke:applications` exercises create → requirement → snapshot → pack.

---

## 2026-11-10 · M2 — projects, versioned files, scheme suggestions (`e3ddb61`)

### Added
- Projects with stage, format, logline, dates, and a file panel (upload, download, delete).
- File versions increment per title per owner; bytes live in `data/files/`, never in SQLite.
- Scheme suggestions: opportunity ↔ project links scored by shared disciplines, open status and deadline
  proximity.
- Snapshot manifests include linked project files.

### Verified
- `npm run smoke:projects`; upload/download round-trip on the installed app.

---

## 2026-11-10 · M1.6 — polymorphic applications (`29af71f`, `422a6eb`)

### Added
- `applications` can point at an opportunity **or** a job, enforced by SQLite triggers.
- Requirement templates per subject kind, copied into a checklist on creation.
- Snapshots capture the checklist state at submission.

### Verified
- `scripts/applications-smoke.ts` (`npm run smoke:applications`).

---

## 2026-11-10 · M1.5 — job boards, scoring and the Jobs tab (`f5f7968`, `81b8c09`, `db4659a`)

### Added
- Six adapters: IFTN, Performing Arts Forum, ArtsJobs, jobs.ac.uk, Arbeitnow, jobs.ge.
- Reconciliation runner: fingerprint dedupe, unseen→archive, `scrape_runs` history.
- Deterministic scoring with reasons, exclusion list, board focus, category vocabulary, Settings panel.
- Jobs tab, job detail, star, notes, daily digest, retention job.

### Verified
- `npm run jobs:dry` per board; stored rows reconcile across runs without duplicates.

---

## 2026-11-10 · M1 — deadline engine and macOS install (`3c16b79`, docs `39a974b`)

### Added
- Screen Ireland and Arts Council adapters, conditional GETs, `raw_snapshots`, date parsing.
- Reminder sweep at configurable thresholds; inbox + native notification; ICS feed at `/api/calendar`.
- In-process scheduler via `instrumentation.ts`; LaunchAgents for server and menu bar; install script.

### Fixed later
- `374aa83`: `launchctl bootstrap` raced a just-booted-out agent; now retried.

---

## 2026-11-10 · M0 — foundation (`b247f20`)

### Added
- Next scaffold, Tailwind design tokens, three-tab shell, Drizzle schema, migration runner, FTS5 index
  with triggers, seed data, and the macOS-flavoured page structure.

---

## How to keep this file true

1. **Every behaviour-changing commit gets an entry.** Docs-only commits get a one-liner or none.
2. Write the **why**, not just the what: "the list ignored the score unless a chip was pressed" is worth
   more than "changed filtering".
3. Under `Verified`, say what you actually ran. "Typecheck only" is an honest entry; "tested" when you
   only compiled is not.
4. If a commit subject overpromises (as M5's did with "gap checks"), correct it here rather than
   letting the subject become folklore.
5. Add the hash. It is the link between prose and diff.


## Final delivery stage and cast & crew
- New film stage "Final delivery" (after Post, before Out on submission).
- Cast & crew on film projects (role + name, editable). "Fetch film details" also adds credits found on the FilmFreeway page; "Add credits from IMDb" reads a saved IMDb "Full cast & crew" page or pasted text. Only missing credits are added. Migration 0008.
