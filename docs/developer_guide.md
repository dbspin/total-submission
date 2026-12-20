# Developer guide — recipes and safety rails

Written so an engineer (or an agent) can change this project **without reading the whole codebase first**.
Read the recipe that matches your change, follow the verification ladder, update the changelog.

- Structure: [architecture.md](./architecture.md) · ownership and contracts: [components.md](./components.md)

## 1. Start here

```bash
npm install
npm run db:reset          # migrate + seed a fresh ./data/app.db (dev only)
npm run dev               # http://localhost:4317   ← stop the installed app first
```

| Need | Command |
| --- | --- |
| every offline check, quietly | `npm run check` (or `npm run check sync settings`) |
| screenshots with sample data | `bash scripts/screenshots.sh <folder> [/page ...]` |
| type safety | `npm run typecheck` |
| production build | `npm run build` |
| smoke: funding + search | `npm run smoke` |
| smoke: applications | `npm run smoke:applications` |
| smoke: projects | `npm run smoke:projects` |
| dry-run one funding source | `npx tsx scripts/scrape-dry.ts arts_council` |
| dry-run one job board | `npx tsx scripts/jobs-dry.ts arbeitnow --max 12` |
| check the event parsers offline | `npm run events:check` |
| check the Screen Skills Ireland reader offline | `npm run training:check` |
| dry-run event listings (live, no writes) | `npm run events:dry -- all` or `-- events-berlin-de` |
| read every event listing (writes) | `npm run events` |
| refresh everything (writes) | `npm run scrape` / `npm run jobs` (`--force` ignores ETags) |
| AI key/ledger sanity | `npm run ai:check` |
| schema change | edit `schema.ts` → `npm run db:generate` → `npm run db:migrate` |
| ship to /Applications + launchd | `npm run install:macos` |
| remove the install | `npm run uninstall:macos` |

**Two databases exist.** Dev uses `./data/app.db`; the installed app uses
`~/Library/Application Support/Total Submission/data/app.db`. A script acts on the installed one only if
you pass `TOTAL_SUBMISSION_DATA_DIR="/Users/<you>/Library/Application Support/Total Submission/data"`.
Verifying against the wrong database is the most common false "it works".

## 2. Verification ladder (cheapest first)

1. `npm run typecheck` — catches contract breaks, not behaviour.
2. The narrow script: `jobs-dry`, `scrape-dry`, `smoke*` (`smoke:sync` for anything touching the
   synced tables or `src/server/sync`; `smoke:settings` for anything touching settings or the profile).
3. `curl` the page on the dev server and grep for the new text/absence of the old.
4. `npm run build` — catches server/client boundary mistakes that dev tolerates.
5. `npm run install:macos`, then `curl 127.0.0.1:4317/...` and check `/api/health`.
6. For data changes, confirm in SQL:
   `sqlite3 data/app.db "select archived, count(*) from jobs group by archived;"`

Say which rung you reached in the changelog. "Typecheck only" is honest; calling it "tested" is not.

## 3. Change what the Jobs tab lists (no code)

Almost always the right first move — settings beat code here.

1. Settings → **Job search**: untick a category, edit a category's keyword list (comma separated), or add
   terms to the exclude list. Saving re-scores every stored job immediately.
2. If a *board* should stop emitting whole classes of adverts, use its config in
   `SEED_JOB_BOARDS` (`seed-data.ts`): `city`, `language`, `focus`, `keywords`.
3. Adding a category is code: `DEFAULT_JOB_CATEGORIES` in `jobs/categories.ts` — give it `id`, `label`,
   `description`, `enabled`, and `terms.en` (+ `de`, `ka`). Do **not** bump `jobs.schema_version`;
   overrides are keyed by id and unknown ids are simply ignored.
4. Word-match traps: the scorer uses substring matching on the title. "art" matched "department" once.
   Prefer specific multi-word terms ("video editor"), and put generic killers in `jobs.exclude_terms`.
5. After changing vocabulary: `npx tsx scripts/jobs.ts --force` (or press **Check boards**) then verify
   with `sqlite3 ... "select match_score, title from jobs where archived=0 order by match_score desc limit 10;"`

## 4. Add a job board adapter

1. Create `src/server/jobs/adapters/<board>.ts` exporting a `JobBoardAdapter`:
   `key`, `label`, `transport`, `notes`, optional `focus: "arts"`, optional `defaultConfig`, `fetch`
   (use `fetchJson`/`fetchDocument` from `scrapers/http.ts`), and `parse(body, {config})`.
2. `parse` returns `ScrapedJob[]`. Set `focus: "arts"` only if every advert is genuinely in-sector —
   that flag grants a 25-point prior.
3. Register in `jobs/registry.ts` (`JOB_BOARD_ADAPTERS`).
4. Add a seed entry to `SEED_JOB_BOARDS` in `db/seed-data.ts` with `adapterKey`, `name`, `listUrl`,
   `kind: "job_board"`, `country`, and `config` (merged over `defaultConfig`). Seeding is
   `onConflictDoNothing` by key, so an existing install needs a fresh key or a manual row.
5. `npx tsx scripts/jobs-dry.ts <key> --max 8` — check titles, cities, dates by eye.
6. If the board carries every sector, make sure the relevance/language gate is explicit in `parse`
   (`looksEnglish`, `looksArtsRelated`) or in `config`; otherwise the title gate will store nothing and
   you will think the parser is broken.
7. Changelog + verification rung.

## 4b. Add an event listing (Events tab)

1. Prefer, in order: an iCalendar feed (WordPress venues running The Events Calendar serve one at
   `<events page>/?ical=1`, so just seed a row with `adapterKey: "ical"`), a documented XML/JSON feed
   (e.g. Ticketsolve's `shows.xml`), then HTML.
2. For a listing page whose event links share one URL shape, no code is needed: seed it with
   `adapterKey: "cards"` and `config.linkPattern` (and optionally `categoryPattern`). Give art or
   underground listings `focus: "art"` / `"underground"` so their events lean towards picks.
   Otherwise, for HTML, write `src/server/events/adapters/<site>.ts` exporting an `EventSourceAdapter`. Call
   `extractJsonLdEvents` first, then `extractCards` with a `linkPattern` for the site's event URLs.
   Key on URL shape, not CSS classes. Add `pages()` when the listing spans several URLs.
3. Register it in `events/registry.ts` and seed it in `SEED_EVENT_LISTINGS` (`db/seed-data.ts`) with
   its `city`. Sites whose terms forbid automated access (Eventbrite) go in `EVENT_LINKS_OUT`
   instead and are only linked.
4. Add a fixture to `scripts/events-check.ts` (`npm run events:check`), then
   `npm run events:dry -- <listing id>` against the live site, then `npm run events`.
5. robots.txt is enforced by `events/run.ts` on every page; never bypass it.

## 5. Add a funding source adapter

1. Create `src/server/scrapers/<source>.ts` exporting a `SourceAdapter`:
   `{ key, label, notes?, fetch(ctx), parse(html, pageUrl) }`. Use `fetchDocument` from
   `scrapers/http.ts` (conditional GET is handled) and `cheerio` to parse.
2. `parse` returns `ScrapedOpportunity[]`: `title`, `url`, `summary`, `closesAt`, `amount`, `disciplines`,
   `kind`. Parse dates with `scrapers/dates.ts` — never `new Date(text)`, which silently produces garbage
   for "Friday 4 December, 5pm". If the page states no deadline, leave it `null` and say so in the
   summary: the UI labels those "dates unverified", and inventing one is worse than an empty field.
3. Register in `scrapers/registry.ts` (`ADAPTERS`).
4. Seed it in `SEED_SOURCES` (`db/seed-data.ts`) with `id`, `name`, `kind` (funder, festival, publisher,
   residency, market), `url`, `disciplines`, `adapterKey`. Seeding is `onConflictDoNothing`, so an
   existing install needs a new id or a manual row.
5. `npx tsx scripts/scrape-dry.ts <key>` → eyeball titles and dates.
6. `npm run scrape`, then check `/research`. Remember the unseen→archive rule: a selector change that
   returns fewer rows archives the ones it no longer sees.

## 6. Add a page or a section

1. New route: `src/app/<segment>/page.tsx`. Add `export const dynamic = "force-dynamic"`.
2. Read through `queries.ts` (add a function rather than writing SQL in the page).
3. Mutations: import actions from `@/server/actions`; `<form action={...}>`, hidden `id`.
4. Add the tab to `TABS` in `components/nav-tabs.tsx` only for top-level sections (Research, Projects,
   Jobs, Apply, Events). A new section also needs its colour: a `[data-section="…"]` rule and a loud
   header `--band` in `globals.css`. Detail pages hang under those.
5. Reuse the existing visual vocabulary: `card`, `divide-y divide-line`, `font-serif` headings,
   `text-ink-faint` for meta, `Chip` for filters. Copy an existing page before inventing classes.
6. Empty states matter: say why it is empty and what to do next (see the Jobs page).

## 7. Add a server action

```ts
// src/server/actions/<area>.ts, and add its name to actions/index.ts
export async function doThingAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;                       // never throw into the UI for missing input
  const value = String(formData.get("value") ?? "").trim();

  setSetting("some.key", value);          // or call a domain service
  rescoreAllJobs();                       // if the change affects ranking

  revalidatePath("/settings");
  revalidatePath("/jobs");
}
```

Rules:

- Validate and clamp input (numbers via `Number`, strings trimmed). No `throw` for user error.
- Write through a service when more than one table is involved.
- `revalidatePath` **every** page that shows the data; forgetting it is why "the button did nothing".
- `redirect()` must not be inside a `try/catch` — it throws by design and you will swallow the redirect.
- Record the new field names in components.md §5.

## 8. Change the schema (table or column)

1. Edit `src/server/db/schema.ts`.
2. `npm run db:generate` → new SQL file in `drizzle/`. **Read it before committing**, and never edit an
   already-applied file — add another migration.
3. Apply it with `npm run db:migrate` (or just start the app: `getDb()` migrates on boot). The installed
   app migrates on its next start.

Rules of thumb:

- Prefer additive changes: a new column that is nullable or has a default.
- A rename or type change rebuilds the table. Check the triggers in `src/server/db/index.ts`
  (`_insert`/`_update`) and the FTS triggers afterwards.
- SQLite cannot add a `CHECK` to an existing table; that is why the "exactly one subject" rule is a
  trigger pair, not a constraint.
- Update every insert/select that touches the table — TypeScript will find most, not all.
- If a searchable column changes, update the field list in `src/server/db/search-index.ts` **and** drop
  the affected `*_fts` table: `ensureSearchIndex` uses `CREATE ... IF NOT EXISTS`, so an existing FTS
  table keeps its old shape and the triggers will start failing loudly.
- Verify with `sqlite3 data/app.db ".schema <table>"` and a smoke script.

## 9. Add an AI feature

```ts
const result = await callJson<MyShape>({
  feature: "my_feature",            // appears in the spend panel
  system: "…",
  user: prompt,
  schema: MY_JSON_SCHEMA,
  schemaName: "my_shape",
  maxOutputTokens: 700,
});

if (!result.ok) {
  // Show result.error. Do not retry automatically.
  return;
}
```

- `callJson` already enforces: `llm.enabled`, provider key, model id, monthly cap, usage → ledger.
- Never call a model during a page render or a scheduled job. AI is user-triggered only.
- Keep prompts short: the capture path truncates page text to 8,000 chars to bound cost.
- Log the feature name in the changelog; the ledger groups by it.
- Check with `npm run ai:check` (it must behave gracefully with **no** key: refusal, zero ledger rows).


## 10. Add a settings key

1. Add it to `DEFAULT_SETTINGS` in `db/seed-data.ts` with a sensible default and a comment. Seeding is
   `onConflictDoNothing`, so existing installs receive the new key on next boot — but a changed default
   will **not** overwrite a value the user already has.
2. Read it with `getSetting("key", "default")` (never `process.env` for user preferences).
3. Add the control (a Settings section or component) and read the field in its action.
4. Add a row to the settings table in components.md §4.
5. **Settings must carry over between versions.** People update the app, not their data, and must
   never be asked to redo setup or find a choice reset. So: new keys only ever get a default (step 1);
   never rename or repurpose an existing key, change the meaning of a stored value, or drop a value an
   older build could have written (a country code, an art-form id). If a stored shape has to change,
   write an additive migration in `db/seed.ts` that reads the old shape and keeps working when it is
   absent (see `JOB_SETTINGS_VERSION`). Profile choices (`profile.*`) are read through `loadProfile`,
   which treats a missing or unknown value as "no choice made". Run `npm run smoke:settings`; add the
   new key's default check there, and add a new country code to `EVER_SHIPPED` in that script.

## 11. Add a scheduled job or a notification

A scheduled job is one entry in `JOBS` (`jobs/scheduler.ts`): `name`, `label`, `everyMs`,
`run(): Promise<string>`. It must be idempotent, bounded, and return a one-line summary for Settings.
`job_state` bookkeeping is handled by `runJob`. If the interval should be user-editable, read it inside
`intervalFor()` rather than at module load.

Notifications: `notify({ kind, title, body?, url?, entityType?, entityId?, silent? })`. Use an internal
`url` (`/research/...`, `/jobs/...`, `/apply/...`) so the inbox link opens the right page in a new tab.
`silent: true` suppresses the macOS banner for bulk imports.

## 12. Bulk import from a spreadsheet or notes

**The person's own lists never go in this repository.** They live in their documents folder,
`documentsDir()` in `db/paths.ts`: `~/Documents/Total Submission` on a Mac, `<data>/documents`
elsewhere, `TOTAL_SUBMISSION_DOCUMENTS_DIR` overrides both. The server creates it, with an `Imports/`
folder and a README, on boot. `.gitignore` refuses `scripts/imports/`, `*.xlsx` and `*.xls` as a
backstop.

```
~/Documents/Total Submission/
  Imports/     JSON lists: { "projects": [...] } or { "submissions": [...] }, plus file-aliases.json
  Writing/     the writing itself, for the file importer
  Tools/       the person's own generators (spreadsheet → JSON); not part of the app
```

Settings → "Import from your documents" imports every list in `Imports/` (projects first, so
submissions find them). The same from a terminal:

```bash
npm run import:projects -- --dry             # preview every list in Imports/
npm run import:projects                      # write to ./data
npm run import:projects -- --file x.json     # one list from anywhere
TOTAL_SUBMISSION_DATA_DIR="$HOME/Library/Application Support/Total Submission/data" \
  npm run import:projects                    # write to the installed app
```

The logic is `src/server/imports/manifests.ts`. It validates format, stage and discipline, skips a
project whose title already exists (or is a prefix of one), skips a submission already recorded
(project, outlet, status, date), and never overwrites anything.

**Trap:** a bare title prefix counts as a duplicate only when *neither* title marks a medium in
parentheses, so "Novel" vs "Novel (working title)" is one work but "Film (Feature)" and
"Film (Short Film)" are two. Deleting a row and re-importing is still the way to rename.

To attach the writing itself:

```bash
npx tsx scripts/import-project-files.ts --dry      # reads <documents>/Writing; --dir for another folder
npx tsx scripts/import-project-files.ts
```

It groups files by a cleaned filename (dates, "copy", "(flash ver)" stripped, plus any `stripPrefixes`
from `Imports/file-aliases.json`), picks the **newest modification time** (editable format wins a tie:
docx > doc > odt > rtf > md > txt > pdf), maps the piece to a project (the `aliases` in
`file-aliases.json`, then prefix, then edit distance ≤ 2), and saves bytes through `saveBytes`. A file
already attached (same sha) is skipped; unmatched files are reported, never guessed.

FilmFreeway's "Export submissions" is a **SpreadsheetML `.xls`**. Its status mapping: Withdrawn on either
axis → `withdrawn`; Incomplete → `withdrawn`; Selected / Finalist / Semi-Finalist / Honorable Mention →
`accepted`; Not Selected → `rejected`; else `sent`. "Notification Date" is the *expected* date, so it
belongs in notes, never `responded_at`.

**Trap:** correlated subqueries in Drizzle must name the outer table literally
(`where a.project_id = projects.id`). `${projects.id}` renders as a bare `"id"`, which SQLite resolves
against the inner table and silently returns 0 — that is how the Projects overview and Apply checklist
counts sat at zero without any error.




## 13. Add a smoke script
Copy `scripts/projects-smoke.ts` (create → act → assert → clean up), add an npm script, and point it at
a temporary `TOTAL_SUBMISSION_DB` so it cannot damage real data. Smoke scripts are the cheapest
regression net here; add one when you touch a service with multi-table writes.

## 14. Invariants — do not break these

1. **Nothing user-visible is deleted for being stale.** Set `archived`, and offer Restore.
2. **An application has exactly one subject.** The triggers in `db/index.ts` enforce it.
3. **Secrets and personal data never enter the repo.** Keys go in the Keychain or env, never SQLite;
   the person's lists, writing and source spreadsheets go in their documents folder (§12).
4. **AI is user-triggered.** No model calls in renders, sweeps or scheduler jobs. The cap lives in
   `callJson`, not in the UI.
5. **Deterministic first.** Matching and dates are code; a model is not the answer to a parsing problem.
6. **Absent ≠ no.** A null deadline/salary/location stays null and the UI says "unverified".
7. **Settings hold overrides, never copies.** Writing a full copy of `DEFAULT_JOB_CATEGORIES` freezes the
   vocabulary and blocks future improvements.
8. **One write path per concern.** Read SQL in `queries.ts`, model calls in `llm/client.ts`,
   notifications in `notify.ts`, file bytes through `saveBytes`.

9. **Synced tables need an `id` text primary key and an `updated_at`.** Adding a table to
   `SYNCED_TABLES` without both breaks the merge. A new column on a synced table travels automatically;
   an older app ignores columns it does not have.

## 15. Traps we have already hit

| Symptom | Cause | Fix |
| --- | --- | --- |
| Forced refresh reports "not JSON" | forced run still sent the stored `ETag`; server answered `304` with an empty body | omit conditional headers when `force` (`jobs/run.ts`) |
| Re-scoring zeroed good matches | `rescoreAllJobs()` passed `descriptionMd` where the scorer reads `description` | map the field before scoring |
| Irrelevant ads listed | the list did not apply `min_score` unless "matched only" was pressed | score gate is the default; "Every posting" is opt-in |
| "Art" jobs in a pharma ad | substring matching: "department" contains "art" | word-boundary regexes for Latin, stems for Georgian |
| Everything on a specialist board dropped | an early `return 0` sat before the arts-board prior | return early only for general boards |
| Backup fails the second time | `VACUUM INTO` refuses to overwrite | timestamped filenames |
| Button "does nothing" | missing `revalidatePath` for the page showing the change | revalidate every affected path |
| Redirect swallowed | `redirect()` inside `try/catch` | call it after the try block |
| Stale page data | missing `export const dynamic = "force-dynamic"` | add it |
| "Works in dev, not installed" | two databases and two builds | point `TOTAL_SUBMISSION_DATA_DIR` at the installed folder and verify there |
| `next start` warns about `output: standalone` | the installer runs `.next/standalone/server.js` | use the install script for the real thing |

## 16. Definition of done

- [ ] `npm run typecheck` clean.
- [ ] The narrow script for the area run (`jobs-dry`, `scrape-dry`, `smoke*`, `ai-check`).
- [ ] The page checked on the dev server (curl is fine — grep for the new text).
- [ ] `npm run build` clean if a server/client boundary moved.
- [ ] `npm run install:macos` + `/api/health` when it ships; the installed DB checked separately.
- [ ] Changelog entry: what, why, how verified, and the hash.
- [ ] components.md updated if a form field, contract or module ownership changed.
- [ ] architecture.md updated if a table, pipeline, scheduler job or dependency changed.
- [ ] No stray files; `git status` clean before hand-off.

## 17. Keeping these docs honest

| Change | Update |
| --- | --- |
| every behaviour change | `changelog.md` |
| new/renamed action field, module or contract | `components.md` |
| new table, route, pipeline, scheduled job or dependency | `architecture.md` |
| new recipe, or a trap you just escaped | this file |

Docs are part of the change, not a follow-up. If a claim here turns out to be wrong, correct it in the
same commit that proves it wrong — the next agent will trust these files instead of reading the code.

