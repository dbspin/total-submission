@AGENTS.md

# Total Submission: working notes for coding sessions

Local-first macOS app for tracking funding calls, projects, jobs, applications and events.
Next 16 (App Router), React 19, SQLite (better-sqlite3 + Drizzle), Tailwind 4. No account, no server.
**The GitHub repo is public.** Default branch: `master`.

## Don't read whole

Search first, then read the range you need.

- `drizzle/meta/*.json`: generated snapshots, 50-80 KB each. Never read them.
- `docs/changelog.md`: add your entry at the top; read only the first 40 lines for format. Never
  read `changelog-archive.md`.
- `src/server/queries.ts`, `db/seed-data.ts`, `app/globals.css`,
  `launcher/MenuBar.swift`: 1000+ lines each.
- `docs/PLAN-*.md`: finished plans, history only.

Read only when relevant: `docs/architecture.md` (pipelines, data model, sync, AI path),
`docs/components.md` (routes, modules, form field contracts), `docs/developer_guide.md`
(recipes for adapters, pages, actions, schema, settings, AI, jobs; known traps).

## Map

| Path | What is there |
| --- | --- |
| `src/app/` | pages (`focus research projects jobs apply events settings welcome notifications`) and `api/` |
| `src/components/` | UI; `help-content.ts` (in-app help), `tooltip-layer.tsx` (`data-tip`) |
| `src/lib/` | shared, client-safe: theme, profile options, locale, places |
| `src/server/actions/` | all mutations, one file per area, re-exported by `index.ts`; `FormData` names are the contract |
| `src/server/queries.ts` | page reads |
| `src/server/db/` | `schema.ts`, `seed-data.ts` (incl. `DEFAULT_SETTINGS`), `seed.ts`, `paths.ts`, FTS |
| `src/server/{scrapers,jobs,events,feeds}/` | ingestion adapters and registries; `jobs/scheduler.ts` |
| `src/server/{projects,applications,imports,share,sync,sample}/` | domain services |
| `src/server/llm/` | the only place model requests happen |
| `scripts/` | smoke tests, CLI jobs, Mac build and release |
| `launcher/MenuBar.swift` | the Mac app shell (window, menus, updater) |
| `packs/`, `drizzle/`, `data/` | place packs; migrations; local dev database (ignored) |

## Run and check

```bash
npm run dev          # http://localhost:4317  (port clashes with the installed app: quit it first)
npm run check        # typecheck + every offline test, quiet, on throwaway data
npm run check sync   # only the checks whose names match
npm run typecheck
npm run build        # when a server/client boundary moved
npm run smoke:<name> # applications projects sync focus settings format sample places share
                     # submittable filmfreeway cast-crew delete-project celebration ai
npm run smoke        # funding + search
npm run events:check # event parsers, offline
npm run build:mac-app
bash scripts/screenshots.sh <folder> [/page ...]   # sample data; LOOK=calm THEME=dark
```

- Browse the dev server as **`localhost`, not `127.0.0.1`**: Next blocks dev assets for other hosts,
  so the page renders but nothing clickable works.
- Run alone, `smoke`, `smoke:applications` and `smoke:projects` write to `./data` (and clean up);
  under `npm run check` nothing does.
- **Never `npm run db:reset` on data that matters.** For a clean app, point
  `TOTAL_SUBMISSION_DATA_DIR` at an empty folder, run `npm run db:migrate`, then `loadSampleData()`.
- The installed app's data is in `~/Library/Application Support/Total Submission/data`, not `./data`.
  Don't change it without a yes; back it up first.
- The checkout may be shared with other sessions. If another is working, clone elsewhere rather than
  switching branches under it.

## Standing rules

**UI**
- Use the tokens in `globals.css` (`ink`, `paper`, `surface`, `line`, `accent`, `on-signal`, …), never
  raw colours.
- Two looks: loud (default, `data-look="loud"`) and calm (stored as `field`). Each has light and dark
  (`data-mode`). Check all four. Text on signal colours uses `on-signal`; outlines use `--edge`.
- Tooltips are `data-tip="…"` on the element.
- When behaviour changes, update `src/components/help-content.ts`, the affected `data-tip`s and
  `docs/changelog.md` in the same commit.
- Settings save on click (`AutoSaveForm`, `Choice`); no Save buttons. Alerts go through
  `server/notify.ts`; Mac notifications are off by default.
- AI controls and their help text stay hidden unless a key was added (`aiReady()`). Say which provider
  gets the text before sending. Keys live in the keychain, never SQLite. No AI in renders or jobs.

**Settings and data must survive updates**
- A new key gets a default in `DEFAULT_SETTINGS`. Never rename or repurpose a key, change a stored
  value's meaning, or drop a value an older build could have written.
- Add new country codes to `EVER_SHIPPED` in `scripts/settings-carryover-smoke.ts`; never remove any.
  Run `npm run smoke:settings`.
- Sample rows have `sample-` ids. Queries feeding **sync, export, share or import matching** must
  exclude them (`notSample(column)` from `server/sample/sample-data.ts`, or `NOT LIKE 'sample-%'`).
- Synced tables need a text `id` and `updated_at`. Which settings sync: `isSyncedSetting`.
- Don't delete stale things: set `archived` and offer Restore. Unknown dates stay null.

**Migrations**
- Edit `schema.ts`, then `npm run db:generate` (next number after the last in `drizzle/`), read the
  SQL, commit SQL + `meta/`. Never edit an applied migration.
- If `master` gained a migration with your number, drop your SQL, snapshot and journal entry, merge
  `master`, and generate again. Don't hand-renumber.

**Privacy**
- No real names, emails, project or outlet titles, local paths or exports in code, tests, fixtures,
  screenshots, commit messages or PR text. Invent examples. Personal lists live in
  `~/Documents/Total Submission`.

## Pull requests and releases

- Branch from the latest `master`; open a PR into `master`; keep it small.
- Merging and releasing each need the person's yes. Docs-only changes need no release.
- Release from the Mac, on a clean, up-to-date `master`: `npm run release:mac`
  (`DRY_RUN=1` builds without publishing).
- **Never use GitHub Actions**: don't add workflows or run the existing manual one.
