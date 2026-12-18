# UI pass 2 — Jobs filtering and AI keys

Status: **in progress** · Started 11 November 2026

## The ask

1. "lets have a button in Jobs to just select Dublin jobs."
2. "For Germany, I'm only seeing random IT roles … Please remove these. If there are no jobs that fit
   into the requested categories (listed in settings), don't list any jobs. For example a videography
   job in Berlin would be great. But I am not interested in 'SAP Advanced Business Application
   Programming Developer'."
3. "Again, please provide a Berlin only option."
4. "I'm still not seeing an option in settings to include different AI API keys (e.g.: Deepseek via
   opencode)."

## What is actually wrong

- **The Jobs list ignores the match score unless you click "Matched only".** `listJobs()` only applies
  `min_score` when `matchedOnly` is set, so all 38 Berlin postings rendered — every one of them scored
  0, i.e. matched no category in Settings. The header said "41 scoring 40+", the list said otherwise.
- **Nothing was filtering cities.** `jobs.city` is free text ("Dublin", "Dublin 2", "Berlin,
  Germany", "Berlin Office"), and there was no filter over it.
- **Keys could only be added by CLI.** `secrets.ts` reads the Keychain and `.env.local` but has no
  write path, so the only way to add a DeepSeek/OpenRouter key was
  `security add-generic-password …`. There was also one shared `llm.model_extract`, which means
  switching provider silently kept the other provider's model id.

## Approach

### Jobs — categories decide what is listed (asks 2)
- `listJobs()` applies `match_score >= jobs.min_score` **by default**. An "Everything" chip reveals
  the below-threshold rows for transparency, since the score is always shown per row.
- A general board (Arbeitnow, jobs.ac.uk) now **does not store** an advert that matches no enabled
  category at ingest. Adverts are still counted as fetched, and existing rows fall out via the
  existing "unseen → archive" rule.
- Camera vocabulary gains videographer / videography / video production (EN) and Videograf /
  Videoproduktion (DE), because the user's example role was not in the list.

### Jobs — place chips (asks 1 and 3)
- New `city` filter: case-insensitive `LIKE %city%` over `jobs.city`.
- Chips **Dublin** and **Berlin** sit after the country chips, each with a count; they also set the
  country so the two filters cannot contradict each other. Chips are hidden when the count is 0.
- Berlin is a first-class chip rather than a board config detail, so it works for every board.

### Settings — one key per provider, entered in the UI (ask 4)
- `secrets.ts` gains `setSecret()` / `deleteSecret()` writing to the macOS Keychain
  (`ie.totalsubmission.<provider>`), refusing politely where the Keychain is unavailable.
- New action `saveAiKeyAction` stores or clears a key and clears the in-memory cache, so the change
  is live without a restart.
- The AI card shows **both** providers with status (`from keychain`, `from env`, `not set`), a masked
  preview, a password field and Save/Remove.
- Model ids are remembered **per provider** (`llm.model_opencode`, `llm.model_openrouter`), so
  switching to OpenRouter does not leave `glm-5.3` behind. `llm.model_extract` mirrors the active one,
  keeping existing callers working.

## Files

- `src/server/queries.ts` — score gate, city filter, city counts
- `src/app/jobs/page.tsx` — place chips, "Everything" chip, empty-state copy
- `src/server/jobs/run.ts` — ingest gate for general boards
- `src/server/jobs/categories.ts` — video vocabulary
- `src/server/secrets.ts`, `src/server/actions.ts`, `src/server/llm/client.ts`
- `src/components/ai-spend-section.tsx`, `src/app/settings/page.tsx`

## Verification checklist

- [x] Jobs list defaults to score ≥ 40 (42 rows); "Every posting" reveals the hidden ones
- [x] Germany shows nothing — all 38 Berlin ads matched no category and are not stored; the page says
      so instead of showing SAP roles
- [x] A videography title scores as Camera: "Videographer (m/f/d)" → 70, category `camera`
- [x] "SAP Advanced Business Application Programming Developer" → 0 (title gate + exclusion)
- [x] Dublin chip: 11 postings, all Dublin; Berlin chip present at 0, so the option never disappears
- [x] Key write/read/clear verified through `setSecret` / `deleteSecret`: keychain, masked `sk-…-key`,
      then `missing` after Remove — the Settings buttons call exactly these
- [x] Provider switch keeps each provider's model (opencode `gpt-5.4-mini`, OpenRouter separate)
- [ ] Not clicked through in the browser (curl only); the save buttons reuse the tested functions

## Notes

- **Why Germany had 38 IT roles:** the list ignored `min_score` unless "matched only" was pressed, so
  every stored posting rendered. `scoreJob` also accepted a keyword found anywhere in a 6000-character
  description, which let "n8n" ads through on the word "editor". General boards now require the match
  in the title; body matches only count for specialist boards.
- **`rescoreAllJobs()` was blind to descriptions** — it passed `descriptionMd` where the scorer reads
  `description`, so a re-score silently zeroed body-based matches. Fixed.
- **Forced board runs re-sent the stored ETag**, got an empty `304`, and reported "not JSON". A forced
  run now fetches unconditionally.
- **`llm.model_opencode` / `llm.model_openrouter` are seeded defaults**, inserted with
  `onConflictDoNothing`, so an existing install gains them without losing its saved model.
- The key is only stored in the macOS login keychain (`ie.totalsubmission.<provider>`), never SQLite.
  Where an env var exists it still wins — that is reported as `from env`.

