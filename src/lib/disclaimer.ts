/**
 * The status-and-disclaimer words shown inside the app: in the first-run
 * notice, in Settings and in Help. The same message lives in DISCLAIMER.txt
 * (copied into the disk image and the release notes) and at the top of the
 * README. If you change the meaning here, change those too.
 */
export const DISCLAIMER_TITLE = "Status and disclaimer";

export const DISCLAIMER_POINTS: { term: string; text: string }[] = [
  {
    term: "A hobby project",
    text: "Total Submission is a hobby project made by one person in their spare time. It may change, break or stop being maintained at any time, without notice.",
  },
  {
    term: "As is, at your risk",
    text: "It is provided \u201cas is\u201d, without warranty of any kind, and you use it at your own risk. The code is licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.",
  },
  {
    term: "Your data stays here",
    text: "The app is local-first. Everything you enter is stored on this Mac, and the maker holds none of it and can\u2019t see or recover it. Only what you choose to send leaves the Mac: an AI request you ask for, a sync folder if you turn sync on, and the public web pages the app reads.",
  },
  {
    term: "Back up your data",
    text: "Software can fail. Keep your own copies of everything you enter. Settings \u2192 Share exports your projects, and Settings \u2192 Backup saves everything (files included) as one dated archive in a folder you choose, such as iCloud Drive, and can do it weekly. The nightly snapshots sit in the same data folder as the database, so they won\u2019t help if that disk fails: keep your backups somewhere else too. Settings \u2192 Data folder shows where it is.",
  },
  {
    term: "Other sites\u2019 rules",
    text: "The app reads public listings (funding calls, job boards, events, training) from the sites that publish them. This happens on your own Mac, as you. You are responsible for respecting each site\u2019s terms and rules; if a site asks not to be read this way, don\u2019t use that source.",
  },
  {
    term: "Not advice",
    text: "Nothing here is professional, legal or financial advice. Deadlines, funding calls, jobs, events and listings are gathered automatically and can be wrong, out of date or missing. Nothing is guaranteed. Always check the original source before you rely on it or apply. A deadline shown here is a pointer, never a promise.",
  },
  {
    term: "Not affiliated",
    text: "The maker is not affiliated with FilmFreeway, Submittable, IMDb or any funder, festival, publisher, employer or other organisation the app lists.",
  },
  {
    term: "Open Anyway",
    text: "The app isn\u2019t signed with an Apple Developer ID, so macOS will probably refuse to open it the first time. Drag it to Applications and open it once, then go to System Settings \u2192 Privacy & Security, find the message about \u201cTotal Submission\u201d, click Open Anyway and confirm. On older macOS, right-click the app and choose Open. Only do this for a copy from the project\u2019s own GitHub releases page.",
  },
  {
    term: "Updates",
    text: "The app checks the project\u2019s GitHub releases for updates and downloads them from there. Updates keep your data, but back up first.",
  },
];

/** Settings key that remembers the first-run notice was accepted. */
export const DISCLAIMER_SETTING = "disclaimer.acknowledged";
