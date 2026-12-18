# UI pass 1 — tab by tab

Status: **done** · Started 10 November 2026 · Completed 10 November 2026

Every change request is recorded here before implementation, so nothing is lost and later passes can
see what was asked and what was assumed.

> **Note on "Home page":** there is no separate home route — `/` redirects to `/research`. Items
> 1a–1c therefore apply to the **Research** tab, the landing page.

---

## 1. Research (landing page)

### 1a. Deadlines can be binned

**Ask:** allow deadlines to be binned when they are not relevant.

**Approach**
- Reuse `opportunities.archived` as the bin flag — it already means "keep the row, hide it".
- `binOpportunityAction` / `unbinOpportunityAction`; a Bin button on each deadline row, kept outside
  the row link so it is not a nested interactive element.
- Binned items leave the deadline list, radar, ICS feed and reminder sweep.
- A "Binned (n)" toggle shows them so a mis-click is reversible.
- A user-binned opportunity stays binned even when a scraper sees it again: user intent wins.

### 1b. County council and local film funding sources

**Ask:** include County Council and local film funding schemes (supplied list; some details may be
inaccurate or out of date).

**Approach**
- Add the *organisations* as `sources` (kind `funder`, country IE). Sources are the directory;
  individual calls arrive via adapters or manual add.
- Descriptions carry the typical award and cycle from the list, and say plainly that dates are
  unverified.
- Supplied URLs are used where given; where only an email or nothing was supplied, the council's main
  site is used and the contact is named in the description — these need checking.

**Adds 17 sources:** Kildare (Short Grass), Wicklow, Laois, Offaly, Sligo/Leitrim/Roscommon
(Creative Heartlands), Limerick/Clare/Tipperary (ENGINE Shorts), Cork/Kerry/Waterford (Deascéal),
Dún Laoghaire–Rathdown (First Frames), South Dublin (Creative Ireland Film Award), Clones Film
Festival, TG4 (Tús / Céim Eile), Screen Wexford (New Voices), National Talent Academies, Ardán / RTÉ,
Film Mayo, Galway Film Centre.

### 1c. "Manually Add funding source"

**Ask:** move the paste-URL box to the bottom of the page and headline it "Manually Add funding
source".

**Approach:** remove it from the header area, place it after the deadline/sources content, retitle,
keep the cost note. The error banner stays at the top where it is seen.

---

## 2. Projects

### 2a. Overview with submission totals

**Ask:** an overview listing projects by name with a total of submissions.

**Approach:** a compact table above the cards — project, format, stage, applications started,
submitted, linked schemes — ordered by application count. Card grid stays below for browsing.

### 2b. Stages that fit writing, not just film

**Ask:** statuses are film-only; add writing ones such as "draft complete".

**Approach:** one shared vocabulary, because a project is either a film or a text but the pipeline is
the same:

`idea → development → drafting → draft_complete → revisions → financing → production → post →
submitted → published → dormant`

- `stage` is stored as text: TypeScript-only change, no migration.
- The stage strip becomes a wrapping grid rather than fixed columns.
- Existing values keep working; "submitted" suits manuscripts out on submission.

---

## 3. Jobs

### 3a. Germany: Berlin only, English ads only

**Ask:** narrow German jobs to Berlin, and only jobs advertised in English.

**Approach**
- Berlin filter on the Arbeitnow adapter (`city` config), applied to `location`.
- Language is not an API field, so a deterministic heuristic decides: German function words and
  umlaut-heavy tokens in title + description; a high ratio means drop. Ads with "(m/w/d)" but English
  body text are kept.
- Both live in adapter config so they can become per-board settings later.

### 3b. Georgia: film, arts and lecturing only

**Ask:** narrow Georgian jobs to film, arts, lecturing and similar.

**Approach:** jobs.ge exposes no usable category filter in its URL, so the adapter gates on an
English + Georgian arts keyword list (film, cinema, director, script, art, culture, media, TV,
design, lecturer, teacher). Titles are the gate; everything else is dropped before storage.

---

## 4. Notifications

**Ask:** clicking a notification should open the relevant listing in another tab (presumably in
Research).

**Approach**
- Notifications store **internal** paths (`/research/opportunities/<id>`, `/jobs/<id>`,
  `/apply/<id>`) instead of external funder pages.
- The inbox renders each row as a link with `target="_blank"`, so it opens alongside the app.
- Older notifications with external URLs still open correctly.
- A binned deadline still opens its detail page, which shows the binned state.

---

## 5. Settings

### 5a. Other AI options (DeepSeek via OpenRouter)

**Ask:** allow other AI options, e.g. DeepSeek-Flash via OpenRouter.

**Approach**
- New settings: `llm.provider` (`opencode` | `openrouter`), `llm.base_url` (optional override),
  `llm.model_extract`.
- Secrets gain `openrouter` (env `OPENROUTER_API_KEY` or keychain
  `ie.totalsubmission.openrouter`).
- The client resolves key, base URL and endpoint family per provider. OpenRouter is
  OpenAI-compatible (`/chat/completions`); opencode keeps its `/openai/v1/...` paths.
- The model stays free text with suggestions: **the exact OpenRouter model id has to be pasted**,
  because guessing it would be worse than asking.
- The spend ledger is provider-agnostic, so caps and costs keep working unchanged.

### 5b. Remove Editorial & content

Stored categories are overrides only, so removing the default removes it everywhere; a re-rank drops
the affected postings below the threshold.

### 5c. Camera operator, editor, colourist and similar

| Category | Sample terms |
| --- | --- |
| Camera & lighting | director of photography, DOP, cinematographer, camera operator, focus puller, gaffer, steadicam |
| Film / video editor & colourist | editor, colourist, colorist, online editor, assistant editor, conform, post-production, VFX |
| Sound | sound designer, sound recordist, boom operator, re-recording mixer, composer |

"editor" moves from the removed editorial category into post, so nothing double-matches. The
exclusion list still drops "engineer", which means sound *engineers* are filtered out — a deliberate
trade-off recorded here.

---

## Verification checklist

- [x] Bin a deadline → gone from list, radar, ICS, sweep; restorable (5 → 4 live, 1 binned, restored)
- [x] 16 new sources with honest "dates unverified" notes (50 sources total, 25 funders)
- [x] Capture box at the bottom, titled "Manually Add funding source"
- [x] Projects overview shows per-project totals (Applications / Submitted / Schemes)
- [x] New stages selectable and rendered (Drafting / Draft complete / Out on submission on /projects)
- [x] Arbeitnow: Berlin + English only — dry run 300 → 41
- [x] jobs.ge: arts/lecturing only — 311 → 1 today ("Dance Teacher")
- [x] Notification click opens the listing in a new tab (`target="_blank"`, internal paths)
- [x] OpenRouter selectable; selecting it reports the OpenRouter key, not the opencode one
- [x] Editorial gone (0 live postings); camera/post/sound present in Settings

## Notes from implementation

Things that changed during the work, recorded so they are not lost:

1. **Radar was not filtered by bin state.** `upcomingDeadlines()` ignored `archived`, so a binned
   deadline still appeared in the radar strip. Fixed (verified 5 → 4).
2. **ICS and the reminder sweep** also needed the `archived = false` filter; both now have it.
3. **Georgia's gate was too loose at first.** Substring matching meant "department" contained "art",
   so a pharma marketing job passed. Latin terms now match on word boundaries with a stricter list;
   Georgian terms match by stem.
4. **Georgia yields 1 result today**, not dozens. That is the honest state of jobs.ge on 10 Nov:
   the only arts-adjacent role is "Dance Teacher". The strict gate is deliberate — the board is
   checked every 3 hours, so film and lecturing roles will surface when they are posted.
5. **16 sources were added, not 17** — the list's Arts Council entries (Film Bursary, Reel Art) are
   schemes run by an organisation already in the directory, so only new organisations were added.
6. **Board config merge on upgrade.** Existing installs keep their stored board config; new default
   keys are merged underneath it, so the Berlin/arts filters arrive without overwriting anything.
7. **"Editorial & content" removed; arts_admin retained** (still off by default) because it was not
   part of the request.
8. **Model ids are free text.** DeepSeek on OpenRouter needs the exact id pasted in Settings — I did
   not guess one.


