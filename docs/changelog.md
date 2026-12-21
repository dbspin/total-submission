# Changelog

Newest first. Every commit that changes behaviour adds an entry here — the entry says **what changed,
why, and how it was checked**, so a future reader does not have to reverse-engineer intent from a diff.
Format loosely follows Keep a Changelog; dates are the commit dates.

Sections: `Added` · `Changed` · `Fixed` · `Removed` · `Verified`.

---

## 2026-12-21 · Sync: choose the folder, and clear help when macOS blocks it

**Fixed.** Turning on sync with an iCloud Drive folder failed on a Mac with "Sync problem: EACCES: permission
denied, mkdir …". macOS keeps iCloud Drive (also Documents and Desktop) private until the app is let in, and
the app is signed ad hoc, so macOS treats each new build as a new app and may not remember the answer.

**Added.** A **Choose…** button beside the shared folder opens the system folder picker (the Mac app only;
a new `tsNative` message from the Settings page to `launcher/MenuBar.swift`, accepted from localhost only). A
folder picked in macOS's own window is one the app may use, and the app touches it straight away so any
macOS question appears in front of you. When the folder is blocked, Settings now says so in plain words,
with numbered steps and buttons that open System Settings at Files & Folders and at Full Disk Access.

**Changed.** The check of the folder moved to `src/server/sync/folder-access.ts`, which also turns other
failures (full disk, read-only, a file in the way) into plain sentences. A failed Turn on sync no longer
leaves sync switched on at the folder it couldn't use. The old default path is still suggested; typing a
path still works.

**Verified.** `npm run smoke:sync` (new message and probe checks), typecheck, the launcher compiles with
`swiftc`. **Not verified:** the macOS permission prompt and the picker window can't be driven from a coding
session, so whether the picker alone clears the block on the laptop needs trying there.

## 2026-12-21 · Share code box sits above Cards / List

**Changed.** On Projects, the **Have a share code** box moved from the top of the page to just above the kind
filters and the Cards / List switch, where people look when they start to share.

**Verified.** `npm run check`; in the running app (loud and calm, light and dark, 1280px).
## 2026-12-21 · Full backup and restore

**Added.** Settings → Backup now makes one dated archive (`total-submission-backup-….tar.gz`) holding a
consistent copy of the database (SQLite's backup API, checked with `integrity_check`, never a raw copy of
the live file), the attached files, saved pages, the imports folder and shared-project folders the app keeps. It goes to a folder you choose
(default Documents → Total Submission → Backups; iCloud Drive is fine) and runs in the background with
step-by-step progress. Optional weekly backup (off by default) and "keep the last N" (default 8).
Restore… replaces everything after a confirmation, only from an archive that passes checks (nothing
outside the allowed names, no links, not from a newer app), and saves the current data first as
`before-restore-….tar.gz` so a restore can be undone the same way. A typed path restores a file from
anywhere.

**Changed.** The nightly database-only snapshot stays as it was. Help text, the disclaimer's backup point
and the Data folder row now describe both. New settings keys `backup.folder`, `backup.auto`, `backup.keep`
have defaults and do not sync; no existing key changed. `backupNowAction` is replaced by
`startBackupAction`. API keys stay in the keychain and are not in the archive.

**Verified.** `npm run smoke:backup` (round trip, safety copy and undo, refused archives and folders,
pruning, defaults not synced), typecheck, and backup and restore clicked through in the running app on a
throwaway data folder.
## 2026-12-21 · Source checks retry when the network blinks

**Fixed.** The Screen Skills Ireland and Arts Council of Ireland checks were reported as failed. The sites and
parsers are fine: the app's own run history shows both parsing on every recent run (3 schemes, 6 courses), and the
failures were all `fetch failed` or `The operation was aborted due to timeout`, some after 15 minutes, which is
the Mac sleeping or Wi-Fi reconnecting mid-check. A check now retries a failed request twice (after 4 s and 15 s)
before it counts as failed, for every source, so waking from sleep no longer raises a "check failed" alert. Real
HTTP errors (404, 500) are not retried.

**Verified.** Both adapters run live against the sites from this Mac and parse (Arts Council 3 schemes,
Screen Skills 6 upcoming courses); `npm run check`.
## 2026-12-21 · Turning on sync no longer freezes the app

**Fixed.** Turn on sync and Sync now ran the whole first sync inside the click, copying every attached file into the shared folder (often iCloud) one after another on the app's only thread, so the button hung and every page waited behind it. **Changed.** The click now saves the folder and returns at once (buttons say "Turning on…" / "Starting…"); the other Mac's changes merge straight away and attached files are copied across a few at a time in the background, with Settings showing "Syncing now" and refreshing itself. The 5-minute job does the same. **Checked.** Typecheck, `npm run check sync`.
## 2026-12-21 · Pages no longer stall while looking for shared-folder invitations

**Fixed.** Every few minutes, one page (Settings, Projects, any tab) took 6–7 s to open, more often after the app had been running for hours. Cause: the invitation banner is in the layout of every page, and every 20 seconds it listed folders in iCloud Drive, Dropbox, Documents and each cloud drive under Library/CloudStorage, synchronously, while the page waited. A slow or stale cloud mount made that listing last seconds. Now the pages answer from the last scan at once and the scan runs in the background, folder by folder, with an 8-second limit. A new invitation can show one page later than before; joining by pasted link still looks straight away.

**Verified.** `npm run check shared`, typecheck; the call that used to cost about 100 ms per cold page here (6–7 s on the installed app) now returns in about 1 ms.
## 2026-12-21 · Tabs remember where you were

**Added.** Each tab remembers its place while the app is open: its filters, status button, search, an opened item and how far down you had scrolled. Pressing a tab key (or ⌘1–⌘7) returns there instead of to the top. Pressing the key of the tab you are already on goes to its front page. The place is kept in a session cookie (`ts-tabs`, one JSON object, section to address; only same-section paths are accepted back) and the scroll in `sessionStorage`; one-off messages such as error banners are not remembered. Quitting the app forgets it all, so Projects starts on **All** each launch (the Projects filter cookie is now a session cookie too, and also keeps the status button).

**Changed.** Going back to a tab within 30 seconds shows it from the browser-side cache at once (`staleTimes.dynamic`); any save clears it, so edits show straight away. The chosen type and status cards under Projects, and the status cards, show their choice with a light tint instead of the solid colour of the row above (loud, calm, light and dark); in the calm look the chosen status card was not marked at all before. No migration, no stored setting changed.

**Verified.** `npm run check`; production build against 3,000 projects and 5,000 calls: a bare tab key sends to the remembered address, an address from another site or section in the cookie is ignored, Screen → Drafting → Research → back restores both filters and the scroll; the four looks (loud/calm, light/dark) checked in the browser pane. Not measured: the Mac window itself (WKWebView). The server render of Projects is about 30 ms on the installed copy and a tab change took about 90 ms in the browser pane, so a multi-second wait was not reproduced; see the PR.

---

## 2026-12-21 · Projects tab loads quickly with thousands of projects

**Fixed.** With 3,000 invented projects the Projects tab took 1.0–1.5 s to render and sent a 19 MB page. Now it takes about 0.06 s and 380 KB. Causes: every card and row carried its own delete dialog, with five count queries run per project (one of them scanning research notes, which have no project index); the page read every column, including long synopses, for every project; the list view's counts were worked out even in Cards view; and every card was drawn at once.

**Changed.** Cards and List show 60 at a time with a **Show more** link that keeps the filters, kind of work, type, stage and search. The delete dialog is built when you press the bin, and it asks what goes with the project then ("Checking what goes with it…" for a moment). The category, type and stage counts are tallied once. The "only a number as a title" box lists the first 24, with their latest sends fetched in one query, and says so. The remembered category and view and the Screen types are unchanged. No migration and no stored value changed.

**Verified.** `npm run check`; 3,000 projects with ~7,000 submissions, files and applications (`scripts/perf-seed.ts`), production build, before and after timings in the PR; opened the delete dialog and Show more in the running app.

---

## 2026-12-21 · Screen, with types under each kind of work

**Changed.** On Projects the **Film** toggle is now **Screen**. Choosing any kind of work (Screen, Writing, Stage, …) adds a row of its types underneath with counts, for example Screen → Feature film, Short film, Documentary, Animation, TV series, TV drama, TV unscripted, Web series, Comedy. Picking one narrows the cards, list and stage counts; picking another kind of work clears it. The choice is remembered with the view.

**Added.** Three project types: **Comedy**, **TV series** and **Web series** (also in the project form, sharing and import). No migration: formats are plain text, existing projects keep theirs, and old `?category=film` links and saved views open as Screen. A build older than this shows the new types under Other.

**Verified.** `npm run check`; in the running app, see the PR.
---

## 2026-12-21 · Planning tab first, Activity search, accepted / rejected dates, Submitted in Research, Add project in Apply

**Changed.** The To do tab is now **Planning** and is tab 1 (⌘1); Focus, Research, Projects, Jobs, Apply and Activity are 2–7. The route stays `/todo`, so stored hidden-section settings and bookmarks keep working; Focus is still where the app opens. Help and tooltips use the new names and numbers. The README gains requirements (Apple Silicon, macOS 13.5) and the Mac build's minimum version is 13.5.

**Added.** Activity is searched from the header like the other tabs (applications, submissions and the Changes list), with a banner and a Clear search link. Projects: a **Accepted / rejected on** box beside **Sent** (stored in the existing `responded_at`; applications use the existing `decision_at`, also on the application page next to Status). A submission opens in place to amend status, both dates, fee, reply and link; applications get an **Update** form with status and dates. Research: a **Submitted** tab; calls you have already sent leave Deadlines and Past. Apply: **+ Add project** on each column starts an application on a chosen call, for a chosen project, in that status.

**Data.** No migration and no new settings: every field already existed and already syncs and shares. Dates left blank stay null.

**Verified.** `npm run check` (24 checks) and a production build; in the running app on sample data: nav shows Planning as 01 and /nav/1 goes to Planning; Activity search filters rows and shows a clear link; a submission recorded with both dates, amended to rejected with a new date, and counts updated; an application updated from its project; Research Submitted tab lists a call once its application is sent; Apply + Add project created a card in the column showing its project. Not checked: the Mac menu bar ⌘1 to ⌘7 itself (it uses /nav/N, which was), the calm look and dark mode, sync and share between two Macs (no schema change, existing columns).

**Found while testing.** Applications cannot exist without a call or a job (a database trigger), so Apply's + Add project asks for a call as well as a project.

---

## 2026-12-20 · "Not now" on a shared-with-you banner

**Added.** The Projects banner "… was shared with you" has a **Not now** button beside Join. The dismissal is remembered on this Mac only (setting `shared.dismissed_invites_last`, which the `_last` rule keeps out of sync) and nothing is deleted. Dismissed folders stay listed under Settings → Join a shared project with **Show again** and **Join this one**.

**Verified.** `npm run check`; in the running app: dismiss hides the banner, survives reload, Settings lists it, Show again brings it back.

---

## 2026-12-20 · Share with a code

**Added.** The simplest way to share a project or application: **Share with a code** shows a code like
`TS-7AAT-APN4-ZEQF-YVJT-TTYH` to send by Messages or Mail. The other person pastes it under **Projects → Have a
share code** (or Settings → Join a shared project) and the two apps connect directly, with no folder, account or
server of ours, and merge with the usual rules. The code works once and for a day. After that the two apps
reconnect by themselves, with no code, whenever both are open, and changes arrive within a couple of minutes
(a background job checks every minute). The panel shows the code, whether you are connected and when you last
exchanged. **Make a new code** invites another person. **Stop sharing** forgets the pairing. Update files and
iCloud folders remain as alternatives, and the update file is the answer on networks that block direct
connections or when the other person is away.

**How it stays safe.** Finding each other uses the public Hyperswarm network; the connection itself is
encrypted. Nobody is let in on the topic alone: each side proves it knows the code, then the long pair secret,
with a challenge-response, and a file for any other space is refused before it is opened. The network is joined
only while something is shared this way. The pair secret is a setting with "secret" in its name, so it never
syncs between your own Macs.

**Verified.** `npm run peer:check` (two processes, real network): a wrong code finds nobody, a mangled one is
refused, B joins A's project with the code, the code is then used up and a second try fails, and later the two
reconnect with no code and edits made apart meet in the middle. In two running copies of the app: share with a
code, paste it in lowercase with spaces (accepted), join, land on the project, then an edit made on one side
reached the other in about two minutes with no click. `npm run check` passes.

**Not yet tried.** Two different networks, a router that blocks direct connections, a signed and notarized
build, and the code coming through Messages with its dashes mangled (spaces and case are forgiven).

---

## 2026-12-20 · Events: dismiss button; IFI, Light House and Yorck films

**Added.** A small × beside each event hides it on this computer. A dismissed event stays gone when its
listing is read again, drops out of the city counts and Focus, and loses its star. Filters → Dismissed
(shown once something is dismissed) lists them, each with an undo arrow to restore it. New column
`events.dismissed` (migration 0012, default false); scraped events never sync, so a dismissal stays on
this Mac.

Three film listings: the Irish Film Institute (its What's On pages for the next 14 days), the Light House
Cinema (new releases and coming soon) in Dublin, and the Yorck Kinogruppe (new releases from the JSON the
films page embeds) in Berlin. Each film is one row: first to last showing, or the release date at Yorck.
A film listed on several pages is now folded into one row (earliest start, latest end) for every listing.

**Terms, checked 2026-12-20.** All three robots.txt files allow ordinary reading (the app still checks on
every page). The IFI's terms allow personal viewing and downloading and bar commercial use; its
robots.txt also reserves AI training (`ai-train=no`), which this app never does. Light House publishes no
site terms we could find. Yorck's terms cover ticket sales, not reading the programme. None forbids
automated reading, so they are read, not link-only. To stay on the safe side only the title, dates, times
and link are stored, never synopses, notes or posters.

**Verified.** Live dry runs on the Mac against all three sites (`npm run events:dry`). Parser fixtures in
`events:check`; new `npm run smoke:events-dismiss` (fold, dismiss, survive a re-read, restore). Typecheck.

---

## 2026-12-20 · Delete applications; clear the Activity list

**Added.** A bin on each application card in Apply, on the application's own page and on its row in
Activity. It asks first and says what goes with it (checklist, snapshots, attached files); the funding call
or job stays, and a shared application stops being shared on this Mac. In Activity, a × on each change line
and a Clear button empty the history list only, never the items. Nothing is renamed or migrated: the delete
leaves the usual sync tombstone, so a synced Mac removes it too.

The dialog also says when an application is shared through its project (the deletion then reaches the others
at the next sync), and an open clash on a deleted application is dropped.

**Verified.** `scripts/applications-smoke.ts` deletes an application and checks nothing is left behind.
New `npm run smoke:delete-application` (cascade, tombstones, sample rows never travel, clash cleanup, sharing
impact). Typecheck.
## 2026-12-20 · Direct sync between two apps: the connection (not wired up yet)

**Added.** `server/shared/peer.ts`: two copies of the app find each other on the public Hyperswarm network
from a shared secret and exchange update files over an encrypted direct connection, using the update-file
code for the merge, clashes and Activity. Nothing in the app calls it yet, so nothing you see changes. The
next change adds the invite code, key pairing, background reconnecting and the Share and Join screens.

**Changed.** New dependency `hyperswarm` (MIT; native parts `udx-native` and `sodium-native`, which ship
prebuilt files). `next.config.ts` keeps them out of the bundle, and `scripts/build-macos-app.sh` copies the
prebuilds for the build's own architecture into the app so they can be signed with it.

**Verified.** `npm run peer:check`: two separate processes on throwaway data folders found each other over
the real network in a few seconds, B joined A's project, and edits made while apart merged on the next
connection. A built server with the prebuilds copied in loads the module; without them it fails, which is
why the build step exists. Not yet tried: two different networks, a signed and notarized build, or a
strict router.

---

## 2026-12-20 · Share by update file

**Added.** A way to share a project or application with no folder, no account and no server. **Share by
update file instead** on the project or application page starts it; **Send update** makes a small `.tsshare`
file (gzipped JSON: the space, this Mac's side of it and the attached files, up to about 40 MB, the rest
left out and counted) to send by Messages, Mail or AirDrop. Opening one merges it with the existing rules:
quiet merge of different edits, a held clash when both sides changed the same thing, the choice following
across, Activity entries. If the receiver doesn't have the project yet, opening the file joins it. Open
through **Open an update** (project page), **I was sent an update file** (Settings → Join) or by
double-clicking the file in the Mac app (a `.tsshare` document type, handled in `MenuBar.swift`). Taking
in the same or an older update again does nothing; junk and your own update are refused politely.
Sharing through an iCloud or Dropbox folder is unchanged.

**Internals.** `server/shared/update-file.ts` (`buildUpdate`, `acceptUpdate`) rides on the mailbox from the
previous change, so the merge code is untouched. `/api/share/update`: GET downloads, POST takes one in and
needs an `x-total-submission` header, which another website cannot send to this server.

**Verified.** `smoke:mailbox` now runs twice, once copying files between mailboxes and once as update
files, including junk, your own file and a repeat. Tried between two running copies of the app: share,
download, open on the other copy, it joined and landed on the project. Swift file type typechecks; not
yet tried in a built app (see the PR).

---

## 2026-12-20 · Shared spaces can live in an app-owned mailbox

**Added.** Groundwork for sharing without an iCloud or Dropbox folder. A shared project or application can
now use a folder the app owns (`<data>/shared/<space id>`, called a mailbox) with the same layout as a
synced folder, and `adoptSpace` joins from files already on this Mac. Nothing in the app uses it yet, so
nothing you see changes. Sharing through a synced folder behaves exactly as before.

**Verified.** New `npm run smoke:mailbox` (two throwaway data folders, files copied between mailboxes):
start with no folder, join, an edit crossing, a clash held, the choice following. `smoke:shared` unchanged
and passing. Typecheck.

---

## 2026-12-20 · To do tab; Events moves to a header icon

**Added.** A To do tab (sixth key, ⌘6) with three parts: tasks with an optional reminder time (tick off,
snooze 1 hour, tomorrow or next week, edit in place), titled notes (archive and restore) and a scratch pad
that saves as you type. A due reminder is raised once as an ordinary notification, so it shows in
Notifications and joins the grouped Mac notification when those are on; the scheduler checks every minute
and catches up after sleep. New table `todo_items` (migration 0011) and a `todo.scratch` setting with a
default. None of it syncs between computers or leaves the Mac.

**Changed.** Events is no longer a section key. A calendar icon beside Help and Notifications opens it;
it is still hidden when your profile has no Dublin, Berlin or places with event feeds. The Activity key
stays; ⌘1 to ⌘7 now run Focus, Research, Projects, Jobs, Apply, To do, Activity. Help, tooltips and the
Settings and welcome wording that called Events a tab were updated.

**How.** `npm run smoke:todo` (ordering, one notification per reminder, re-fire after a move, archived
and done stay quiet, restart, not synced), typecheck, and a look at the page in loud and calm, light and
dark, at 1280px.
## 2026-12-20 · Sharing in one click

**Changed.** Sharing a project or application is now one button, Share with someone. The app makes the
folder itself in iCloud Drive (Dropbox if there is no iCloud Drive), opens it in Finder, and writes the
note to send ("accept the folder, open the app, click Join") with a Copy button. The folder picker is
only asked for when neither is found, or under Use a different folder. On the other Mac, accepting the
invitation is the only manual step: Projects and Settings look for shared folders that have arrived and show
"… was shared with you" with a Join button. Pasting a location or link is still there, folded away.

**Limits.** iCloud Drive and Dropbox only invite someone from Finder (right-click, Share), with your own
account, so that one step stays manual. The app can't read a web link, so it finds the folder on disk
once it has been accepted.

**Verified.** Typecheck, `npm run check`, `smoke:shared`, and a pass through the running app.
## 2026-12-20 · Fixed: Projects forgot its filter on return

**Fixed.** The remembered Projects filter and layout never restored. The cookie name was exported from
a client component, so the server read it as a reference, not the text, and never found the cookie;
the bare `/projects` page then overwrote the saved choice with All. The name now lives in
`src/lib/projects-view.ts`.

**Verified.** In the running app on sample data: Film + List, open a project, return by the sidebar
and by the back link: Film + List restored. Choosing All is remembered too. Typecheck passes.

---

## 2026-12-20 · Deadline radar hides calls you have already submitted

**Changed.** A call disappears from the Deadline radar once you have an application for it marked
Submitted, Under review, Awarded or Rejected. Drafts and withdrawn applications still show it.

**Why.** There is nothing left to be reminded of after you have sent it in.

**How.** `upcomingDeadlines` skips opportunities that have such an application. Typecheck passes.

---

## 2026-12-20 · Answer bank: keep documents such as a CV and re-use them

**Added.** The Answer bank page has a Documents shelf. Upload a CV (or anything you send more than once)
once; on any application, Attached files now offers "Add from answer bank", which puts a copy in that
application. A bookmark button on any attached file keeps a copy in the bank the other way round. Copies
are independent, so deleting one never breaks another, and a submission snapshot still records exactly
the file that went out. A new "CV" kind is offered in the file picker.

**Changed.** Saved answers are now a compact list (label, words used, limit). Open one to edit it, and press Copy to put its text on the clipboard.

**How it works.** No migration: bank documents are `files` rows with `owner_type = 'bank'` and the fixed
owner `library`. Sync carries them like other attached files (record plus bytes by hash).

**Verified.** `npm run typecheck`, `npm run check`.

---

## 2026-12-20 · Projects remembers the kind-of-work filter and Cards/List

**Changed.** Pick Film or Writing (or List view) on Projects, open a project, and return: the
same filter and layout are still selected. Choosing All or Cards is remembered too.

**Why.** Going back through the sidebar or the back link dropped you onto All every time.

**How.** A small cookie holds the choice; a bare `/projects` restores it. Typecheck passes.

---

## 2026-12-20 · Research: closed calls move to a Past tab

**Changed.** Deadlines now lists only calls still open, soonest first. Closed calls and ones whose
deadline has passed sit in a new Past tab beside Binned, most recent first. Binned is unchanged.
**Verified.** `npm run typecheck`.

---

## 2026-12-20 · Activity: a 7th tab for everything going out, with who changed what

**Added.** A seventh tab, Activity (⌘7, lime), beside Events. One list of every application and every
submission logged on a project: Preparing (soonest next step first), Submitted, Decided, with progress,
dates, a "shared · with Sam" tag and any clashes waiting. Filter chips: everything, preparing,
submitted, decided, shared. A side panel lists what is shared with whom and holds the name other people
see beside your changes (the same name Sync gives this Mac). Under it, Changes: who edited, added,
deleted, ticked off or settled a clash on anything shared, and when. Changes by other people since you
last looked are highlighted; Mark seen clears them. Restore on an edit or a settled clash puts the earlier
values back as a new edit that travels on the next sync.

**How the log works.** Nothing extra travels. Before each sync this Mac compares the shared rows with
how they looked when last logged (those are its own edits), and again after merging each person's file
(those are theirs). The first sync only takes a baseline, so joining does not list everything as new.
The log lives in `activity_log` / `shared_logged` (migration `0010`) and starts from when you started
sharing or joined. Restore cannot bring back a deleted item.

**Changed.** Mac menu ⌘1 to ⌘7 (needs the new build of the launcher to show Tab 7). `SectionId`, the nav
route, help and `topicForPath` know about `activity`. New colour token `--color-lime`.

**Verified.** `npm run smoke:shared` now also checks the join is logged without a flood, edits are
credited by name, a clash is logged with the replaced version and Restore puts it back (once), a deletion is
logged, and the Activity list tags shared items. Typecheck. Screenshots at 1280px in loud and calm, light
and dark: all seven keys fit on one row.

---

## 2026-12-20 · Research search replaces the page, like Jobs

**Changed.** Searching in Research now shows only the results (matching calls, then matching sources)
under a "Results for …" bar with a Clear search link. The radar, places, tabs, notes and the add boxes
are hidden until the search is cleared. Search still looks everywhere, ignoring the profile filter.
**Verified.** `npm run typecheck`; looked at `/research?q=…` with sample data.

---

## 2026-12-20 · Shared projects (phase 1): work on one project with someone else

**Added.** A project, or a single application not under any project, can be shared through its own folder in iCloud Drive or Dropbox, so two people
can work on it in separate copies of the app. The project page has Share this project (pick a new,
empty folder) and, once shared, the folder, who last wrote, Sync now, Stop sharing and a list of clashes.
Settings → Join a shared project takes a pasted folder location (quotes, `~`, backslashed spaces and
`file://` all work) or a web link. The app can't read a web link, so it says what to do (open it, accept
the folder, wait for it to appear) and lists shared folders already on the Mac to pick from. Every
two minutes a "Sync shared projects" job swaps changes. What travels: the project, its submissions,
applications with checklists and answers, notes and attached files (bytes in `files/<sha256>`).
Other projects, the answer bank, settings and keys never do. The live database never goes in the folder.

**Clashes ask.** Each row remembers its edit time at the last sync (`shared_base`). If both sides changed
a row since, and it differs, neither copy is touched: it goes on a list (`shared_conflicts`) with both
versions, and the person chooses Keep mine or Use theirs. The choice is written back with a fresh edit
time and recorded in this Mac's file, so the other person's copy follows it without being asked again.
Edits to different things merge without a question.

**Changed.** `mergeSnapshot` takes options (hold a row back, turn off matching by title) and
`exportFileBytes` can be limited to some files. Device sync is unchanged. New migration `0009` adds
`shared_spaces` (with `kind`: project or application), `shared_base`, `shared_conflicts`. The application page has the same Share panel.

**Not yet.** The Activity panel (who changed what, when) is the next change. Clock differences
between Macs can matter when two people edit within seconds of each other.

**Verified.** `npm run smoke:shared` (two throwaway data folders and one shared folder: join, the
other project staying private, quiet merges, a held clash on both sides, a choice both ways, a deletion,
a web link, stopping). Typecheck.
## 2026-12-21 · Settings says plainly when sync is off

**Changed.** Settings → Sync between computers now shows a warning when no shared folder is turned on
(the folder box is pre-filled with the iCloud suggestion, which looked like it was already in use), and a
note when sync is on but has not run yet. **Why.** A Mac that never pressed Turn on sync silently reported
"not set up", so projects did not move between two Macs. **Checked.** Typecheck.

---

## 2026-12-20 · Rural film schemes checked, and add a funding call by typing

**Added.** 22 short-film funding schemes are in Research as hand-checked rows, each with its last known
cycle (`SEED_FILM_FUNDING`), plus one new source (Dublin City Film Office). Dates that were not published
stay unknown and say so. Research has an "Add a funding opportunity by typing" box: title, funder, link,
deadline, amount, who can apply, notes. No AI and no key. The "from a link" box is unchanged and still
hidden without a key.

**Changed.** Several source links now point at the scheme page instead of a council home page.
Focus Shorts, Frameworks and Actor as Creator already come from the Screen Ireland adapter, so they are not repeated. Dublin City's grant is dated (4 Jan to 11 Feb 2027, 5pm). Corrections to a supplied list: Wicklow's last deadline was 5 Feb 2026, Offaly's 23 Feb, South Dublin's
21 Sept; ENGINE, Clones and TG4 dates could not be confirmed.

**Verified.** Typecheck, `npm run check`, and the typed form clicked in a browser.

---

## 2026-12-20 · Housekeeping for faster changes

**Changed.** Server actions are split by area into `src/server/actions/` (imports are unchanged).
Changelog entries up to 18 December moved to `changelog-archive.md`.

**Added.** `npm run check` runs every offline check quietly on throwaway data.
`scripts/screenshots.sh` makes screenshots with sample data.

**Fixed.** Two checks that failed on a fresh copy (`smoke:applications`, `training:check`).

**Verified.** `npm run check`, production build, and a few actions clicked in a browser.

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

---

Older entries: [changelog-archive.md](./changelog-archive.md).

## How to keep this file true

1. **Every behaviour-changing commit gets an entry.** Docs-only commits get a one-liner or none.
2. Write the **why**, not just the what: "the list ignored the score unless a chip was pressed" is worth
   more than "changed filtering".
3. Under `Verified`, say what you actually ran. "Typecheck only" is an honest entry; "tested" when you
   only compiled is not.
4. If a commit subject overpromises (as M5's did with "gap checks"), correct it here rather than
   letting the subject become folklore.
5. Add the hash. It is the link between prose and diff.
