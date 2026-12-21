/**
 * The words in the in-app help panel. Kept apart from the panel so they can be
 * edited without touching any layout. Each topic opens on its own page of the
 * panel; the panel picks the topic that matches the page you're on.
 *
 * When a feature changes, change its topic here in the same commit.
 */
import { DISCLAIMER_POINTS } from "@/lib/disclaimer";

export type HelpTopic = {
  id: string;
  /** Short name on the topic keys. */
  label: string;
  /** Picks the signal colour (see [data-section] in globals.css). */
  section: string;
  title: string;
  intro: string;
  items: { term: string; text: string; /** Shown only once an AI key has been added. */ ai?: true; /** Replaces the text while there is no key. */ withoutAi?: string; /** Optional link shown after the text; opens in the browser. */ link?: { label: string; href: string } }[];
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "start",
    label: "Start here",
    section: "settings",
    title: "How the app fits together",
    intro:
      "Total Submission keeps your work, the calls it could go to and the applications you send in one place, on this Mac. The sections along the top run in the order you'd use them.",
    items: [
      { term: "01 Planning", text: "Tasks with optional reminders, notes and a scratch pad, for the small things that don't belong anywhere else." },
      { term: "02 Focus", text: "The one thing most worth doing now. Start here if you don't know where to start." },
      { term: "03 Research", text: "Funding, festivals, residencies, publishers and training, with their deadlines." },
      { term: "04 Projects", text: "Your films, books, scripts and stories, with their files and where they've been sent." },
      { term: "05 Jobs", text: "Paid roles from six job boards, scored against what you're looking for." },
      { term: "06 Apply", text: "Every application you've started, with its checklist, from first step to result." },
      { term: "Events", text: "Cheap, art and underground things to do in Dublin and Berlin. It sits behind the calendar icon at the top right, beside Help and Notifications." },
      {
        term: "Money and dates",
        text: "Settings → Money and dates sets the symbol on amounts (euro, pound, dollar or your own) and whether dates are written day first or month first. Both start from this computer's language. Amounts are only labelled, never converted, and what you already saved doesn't change.",
      },
      {
        term: "Your profile",
        text: "What you make, whether you want jobs and where you apply. The first time the app opens it asks; change it any time in Settings → Your profile. It decides which calls show in Research and Focus, and hides Jobs, or the Events icon, if they don't fit. The remaining sections are renumbered from 1, so ⌘1, ⌘2… still match the keys.",
      },
      {
        term: "Checks run by themselves",
        text: "While the app is open, deadlines, job boards and event listings are checked in the background, and only for your art forms, countries and job categories. Settings → Background checks shows when each last ran.",
      },
      {
        term: "Your data stays here",
        text: "Everything is stored on this Mac. Nothing leaves it except an AI request you ask for, and the sync folder if you turn sync on.",
        withoutAi: "Everything is stored on this Mac. Your work only leaves it through the sync folder, if you turn sync on.",
      },
      {
        term: "Status and disclaimer",
        text: "This is a hobby project, provided as is and at your own risk. Back up your data, and check the original source for any deadline. The About key has the full words.",
      },
      {
        term: "Tooltips",
        text: "Rest the pointer on a button, or tab to it, and a short label says what it does.",
      },
    ],
  },
  {
    id: "focus",
    label: "Focus",
    section: "focus",
    title: "Focus: one thing now",
    intro:
      "Focus shows a single suggestion, the most timely thing to move forward, with one small next step. Deal with it and the next one appears.",
    items: [
      {
        term: "What it suggests",
        text: "The next checklist item on an application you've started, a yes or no on an open call, or finding the next deadline for a festival, residency or publisher that has none on file.",
      },
      {
        term: "The big button",
        text: "Does the step: “Yes, start it” makes an application with a checklist, “Done, tick it off” ticks the item, “Save the deadline” records the date you found.",
      },
      { term: "Starred jobs and events", text: "A job you starred asks “are you applying?”; an event you starred asks you to make a plan to go. “Not for me” or “Not going” takes the star off." },
      { term: "Sprint timer", text: "Starts a short timer for the step. It counts down on the page and in the window title, and makes no sound." },
      { term: "Not now", text: "Pushes the suggestion back by a day, three days or a week." },
      {
        term: "Not for me / Drop it / Skip this season",
        text: "Lets it go. A call goes to Research's bin, an application is marked withdrawn, a source is skipped for four months. All can be undone.",
      },
      { term: "Why this one", text: "The reasons it was picked: how close the deadline is, whether you've already started, what kind of call it is." },
      {
        term: "What Focus suggests",
        text: "At the bottom of the page: choose which kinds of thing Focus offers and turn on a once-a-day nudge. Changes save as you make them.",
      },
    ],
  },
  {
    id: "research",
    label: "Research",
    section: "research",
    title: "Research: calls and deadlines",
    intro:
      "Funding schemes, festivals, residencies, publishers and training, gathered from the sources the app tracks. Connected sources are checked automatically.",
    items: [
      { term: "Deadline radar", text: "The calls closing soonest, along the top. Calls you have already submitted are left out." },
      {
        term: "Only yours, or everything",
        text: "Research shows calls for your art forms and countries (Settings → Your profile). Show everything in the strip at the top lifts that; search in Research always looks everywhere, and its results replace the page until you press Clear search.",
      },
      {
        term: "Deadlines, Training & mentoring, Sources",
        text: "Switch between dated calls, courses and mentoring schemes, and the full list of organisations the app follows.",
      },
      { term: "Auto or Manual", text: "Auto sources are read by the app on a schedule. Manual ones are links you check yourself." },
      { term: "Submitted", text: "Schemes you have already applied to (submitted, under review, awarded or unsuccessful). They leave Deadlines and Past once sent, so those lists only show what you can still act on." },
      { term: "Past", text: "Calls that have closed or whose deadline has gone by. They stay out of Deadlines so the list starts with what you can still apply to." },
      { term: "Bin and Restore", text: "Bin hides a call that isn't for you. The Binned view lists them so you can bring one back." },
      { term: "Check now", text: "Reads every connected source straight away instead of waiting for the next scheduled check." },
      {
        term: "Calendar",
        text: "Subscribes your calendar app to every deadline, so they appear next to the rest of your week.",
      },
      {
        term: "My places",
        text: "Cities and regions you add show here as keys. Use the small “+ place” chip at the end of the tabs row (or Settings → My places) to add a city, or a ready-made starter pack. Click one to see only its funders and training. A place's feed items are listed under the keys (feeds carry no closing dates, so open each call to check); links without a feed are under Sources.",
      },
      {
        term: "Add a funding opportunity by typing",
        text: "Open the box near the bottom of Research and type in a call you found yourself: title, funder, link, deadline, amount, who can apply and notes. Only the title is needed. Nothing is looked up or sent, so it works without an AI key.",
      },
      {
        term: "Manually add a funding source",
        ai: true,
        text: "Paste the link of a page the app doesn't know, such as a council scheme or a new prize. It reads the page once with a small AI call.",
      },
      {
        term: "On a call's page",
        text: "Preview here shows the original page inside the app. Start an application makes a checklist for it on Apply. Notes stay with the call.",
      },
      {
        term: "Recent notes",
        text: "Your latest notes, at the bottom of Research. Click one to open the call, job or project it belongs to. A note that belongs to nothing opens in place.",
      },
    ],
  },
  {
    id: "projects",
    label: "Projects",
    section: "projects",
    title: "Projects: the work itself",
    intro: "Each film, book, script, play, radio piece or artwork you're working on, with its stage, files and history.",
    items: [
      { term: "Kind of work", text: "The toggle at the top switches between All, Screen, Writing, Stage, Audio, Fine art and Other. Choosing one adds a row of types under it (Screen shows Feature film, Short film, Documentary, Animation, TV series, TV drama, TV unscripted, Web series and Comedy), and the stage keys and cards below follow both. Press the same type again, or All, to widen it." },
      { term: "Where you left off", text: "Each tab remembers where you were while the app is open: press a tab key and you return to the same filters, status button, opened item, search and scroll position. Press the key of the tab you are already on to go back to its front page. Projects starts on All each time the app opens." },
      { term: "Cards and List", text: "Projects open as cards by default. List shows the same projects as a table with counts of applications, submissions and schemes. Both show 60 at a time; use Show more at the bottom for the next batch." },
      { term: "Card and list icons", text: "A paperclip means files are attached to the project. An hourglass means it is awaiting a reply to a submission or a submitted application. Rest the pointer on one for the count." },
      { term: "Only a number as a title", text: "Some imports (Submittable) give only a number such as 2270. Those are listed at the top with a box to type the real title; press Enter and the submissions stay with it." },
      { term: "Delete a project", text: "The bin button on a card, a table row or inside the project asks first. Deleting removes the project with its submissions, files and scheme links. Applications and research notes stay, no longer tied to a project. It can't be undone, and importing from Submittable or FilmFreeway again won't bring it back. Adding a project with the same title yourself clears that." },
      { term: "Fetch film details", text: "Inside each film project: reads that film's public FilmFreeway page and fills its blank logline and synopsis. Your own text is kept." },
      { term: "Cast & crew", text: "On film projects: a role and a name per row, editable. Fetch film details adds the credits FilmFreeway lists. \"Add credits from IMDb\" reads an IMDb Full cast & crew page you saved (or pasted text); the app never contacts IMDb itself, as its terms forbid automatic access. Both only add missing credits and never change yours." },
      { term: "Stage keys", text: "Filter the list by stage, from idea to published. Ready to Submit is for finished work that is not out anywhere yet. Films have a Final delivery stage (after Post) for the delivery masters, deliverables and paperwork a sale or festival asks for. Press a key again to show every stage." },
      { term: "Add a project", text: "Give it a working title, a format and a stage. The logline is optional." },
      { term: "Budget target", text: "Shown for every format except writing (novels, stories, poems and non-fiction books). An amount saved earlier is kept if you change the format." },
      { term: "Files", text: "Attach drafts, treatments and budgets. Pick the kind first, then choose the file: it is added straight away. Each upload keeps earlier versions." },
      {
        term: "Applications & submissions",
        text: "Click a submission to amend it: mark it accepted or rejected, set the Sent and Accepted / rejected dates, the fee, the reply and the link. On an application, Update changes its status and dates without leaving the project; the title still opens its checklist. One list of everywhere this piece has gone or is going. Applications open their checklist on Apply. Submissions are sends you record here (festivals, magazines, competitions); Submittable and FilmFreeway imports land here too. The counts include applications you have sent.",
      },
      {
        term: "Fits these schemes",
        text: "Link the project to calls in Research it could go to. Linked calls show up as suggestions.",
      },
    ],
  },
  {
    id: "jobs",
    label: "Jobs",
    section: "jobs",
    title: "Jobs: paid work",
    intro:
      "Postings from six arts and general job boards in Ireland, the UK, Germany and Georgia, plus any job feed you add under My places (use the “+ place” chip after the place keys), each scored against your job search settings. Only roles in a category you have switched on, in a country you chose, are listed.",
    items: [
      { term: "Score", text: "How well a role matches your keywords and places. Rest the pointer on it to see why." },
      { term: "Country and city keys", text: "Narrow the list to one place. Everywhere shows them all." },
      { term: "Filters", text: "A button under the place keys opens the second row: kind of job, every posting, starred only. It opens by itself when one of them is on." },
      { term: "Star", text: "Keeps a role at hand, and offers it in Focus as a yes-or-no on applying. Starred roles stay when old postings are cleared out." },
      { term: "Check boards", text: "Reads every board now instead of waiting for the next check, which runs every three hours." },
      {
        term: "On a role's page",
        text: "Preview here shows the advert inside the app. Apply to this job starts an application with a checklist on Apply.",
      },
      { term: "What it looks for", text: "Settings → Job search sets the keywords, places and lowest score shown." },
    ],
  },
  {
    id: "apply",
    label: "Apply",
    section: "apply",
    title: "Apply: applications in flight",
    intro:
      "Every application you've started, from Jobs, Research or Focus, laid out as columns from first steps to result.",
    items: [
      { term: "Columns", text: "Each card sits in the column for its status. Choose a new status under a card and press Move." },
      { term: "Add project", text: "Open + Add project on any column, pick one of your projects and the call it is for, and press Add. It starts an application on that call, tied to the project, in that column, with its checklist. The card shows its project. Every application belongs to a call or a job, so a call is always needed." },
      { term: "Delete", text: "The bin beside Move, on the application's page, and on its row in Activity removes the application with its checklist, snapshots and attached files, after asking. The funding call or job it came from stays. It can't be undone. If it was shared, sharing stops on this Mac and the others keep their copy." },
      { term: "Celebration", text: "Moving something to Submitted (here or inside the application) gives a small tick burst and two soft bell notes. It only happens when you do it yourself, never when the app loads or syncs. Settings → Celebration switches the sound or the animation off; with Reduce Motion on in macOS you get a calm tick." },
      {
        term: "Checklist",
        text: "Open a card to see what the application needs. Tick items off, add your own, or remove ones that don't apply.",
      },
      {
        term: "Draft with AI",
        ai: true,
        text: "On an answer box: drafts or adapts the answer from what is in the box and the stored answers you tick. It names the service your text goes to before you press Send. The draft only goes in the box if you ask, and is kept when you press Save.",
      },
      {
        term: "Check with AI",
        ai: true,
        text: "Inside an application: lists word limits exceeded, empty answers and likely gaps against the call, before you submit. It sends your saved answers and file names, not the files. It can be wrong, so check the call yourself.",
      },
      {
        term: "Answer bank",
        text: "Your stored answers: bios, project descriptions, statements. Insert one into a checklist answer instead of writing it again, or open it on the Answer bank page and press Copy. Documents such as your CV can be kept there too: add one on the Answer bank page, or press the bookmark on an attached file, then use Add from answer bank inside any application.",
      },
      {
        term: "Snapshots",
        text: "Marking an application submitted keeps a copy of exactly what went out, files and answers included.",
      },
      { term: "Pack", text: "Downloads the application's answers and files together, ready to upload or send." },
      { term: "Outcomes", text: "Your success rate and results, filled in as decisions arrive." },
    ],
  },
  {
    id: "activity",
    label: "Activity",
    section: "activity",
    title: "Activity: everything going out",
    intro: "One list of every application and submission, whether you are still preparing it, have sent it, or heard back, with what you share with other people and who changed what.",
    items: [
      { term: "The list", text: "Preparing (soonest next step first), Submitted (waiting to hear) and Decided. Applications and the submissions logged on your projects are in the same list. Filter to one stage, or to Shared. Click a row to open it." },
      { term: "Shared", text: "A tag shows what is shared and with whom. Share a project or application from its own page. Settings → Join a shared project is where someone else joins." },
      { term: "Changes", text: "Who changed what, and when, on anything shared: edited, added, deleted, ticked off. It starts from the moment you started sharing or joined, and is kept on this Mac." },
      { term: "Remove and Clear", text: "The × on a change removes that line from the list, and Clear empties the list. This only removes the history on this Mac: nothing is deleted from the items themselves or from what you share. To delete an application, use the bin on its row." },
      { term: "New", text: "Changes by other people since you last looked are highlighted. Mark seen clears them." },
      { term: "Restore", text: "On an edit, or on a settled clash, puts the earlier values back as a new edit of yours. It reaches the others on the next sync. It can't bring back something that was deleted." },
      { term: "Your name", text: "The box under Shared with others is the name people see beside your changes. It is the same name Sync gives this Mac." },
    ],
  },
  {
    id: "todo",
    label: "Planning",
    section: "todo",
    title: "Planning: tasks, notes and a scratch pad",
    intro: "A small place for what doesn't belong on a project or an application. It stays on this Mac and is never sent anywhere.",
    items: [
      { term: "Add a task", text: "Type it and press Add. Give it a time under Remind me if you want a nudge; leave that empty for a plain task." },
      { term: "Reminders", text: "When a time arrives, a reminder appears in Notifications (the bell), and as a Mac notification if you turned those on in Settings → Notifications. The Mac checks once a minute while the app is running, so a reminder missed while the Mac slept arrives when it wakes." },
      { term: "Snooze", text: "1 hour, Tomorrow or Next week move the reminder later and it fires again at the new time. Changing the time on the task does the same." },
      { term: "Tick off", text: "The square on the left marks a task done. Done lists the finished ones: Restore puts one back, Clear hides it." },
      { term: "Notes", text: "A title and some text, kept until you archive them. Edit one in place; it saves as you type. Archived notes can be restored." },
      { term: "Scratch pad", text: "One free-text space for anything half-formed. It saves as you type and is kept until you change it." },
      { term: "Delete", text: "The bin on a task deletes it for good. Notes are archived first, so nothing goes by accident." },
    ],
  },
  {
    id: "events",
    label: "Events",
    section: "events",
    title: "Events: out and about",
    intro: "Fine art, underground and cheap nights out in Dublin, Berlin and any city you add under My places, from public listings checked twice a day. Open it with the calendar icon at the top right, beside Help and Notifications; it is not in the section keys.",
    items: [
      { term: "Picks or Every event", text: "Picks are the ones that score well for your tastes. Every event shows the lot." },
      { term: "City keys", text: "Show one city or all. Add a city with the “+ place” chip after the city keys (or in Settings → My places); it appears here when it has an event feed. An iCalendar (.ics) feed gives real dates; an RSS feed does not, so its items sit under Everything. Event links without a feed are listed at the bottom." },
      { term: "Score", text: "Rest the pointer on an event's score to see what raised or lowered it." },
      { term: "Open an event", text: "Click an event's title to open its page in the app: when, where, price, why it scored as it did, a star, and the link to the original. Events from My places feeds (RSS or iCalendar) open the same way." },
      { term: "Preview here", text: "On an event's page, Preview here reads the event's own page inside the app, so you needn't click out. The Live page tab shows it as it looks on its site, when the site allows. Open original goes to the site in your browser. Events from link-only sites (Eventbrite and the like) aren't read by the app, so those only open as links at the bottom of the list." },
      { term: "Eye button", text: "On each row of the list, the eye still previews the event's page right there under the row, without opening its page." },
      { term: "Filters", text: "A button under the city and day keys opens the second row: kind of event, free, cheap, starred only. It opens by itself when one of them is on." },
      { term: "Star", text: "Keeps an event on a short list, and Focus asks you to make a plan to go." },
      { term: "Dismiss (×)", text: "The small × beside each event hides it on this Mac, for good: reading the listings again does not bring it back, and it also leaves the counts and Focus. If it was starred, the star comes off. To change your mind, open Filters → Dismissed (it appears once you have dismissed something) and press the undo arrow on the event. Dismissed events stay on this Mac and do not sync." },
      { term: "Cinemas", text: "The IFI and the Light House in Dublin, and the Yorck cinemas in Berlin, add the films showing or opening: one row per film, from its first showing to its last, or its release date at Yorck. Only the title, the dates and times and the link are kept; the cinemas' own descriptions and posters stay on their sites." },
      { term: "Check listings", text: "Reads every listing now." },
      { term: "Where these come from", text: "Each listing, when it was last read and whether it worked. Turn listings on or off in Settings → Events." },
    ],
  },
  {
    id: "inbox",
    label: "Search & notifications",
    section: "inbox",
    title: "Search and notifications",
    intro: "Two buttons at the top right help you find things and keep up.",
    items: [
      { term: "Search (⌘K)", text: "Searches only the tab you are on, never the whole app. Research: calls and sources. Focus: the suggestions waiting for you, by title, organisation, kind and notes, and the one-at-a-time flow carries on with the matches. Settings: hides every section that doesn't match, looking at titles, labels, descriptions and tooltips (try “sync”, “backup”, “dark”, “currency”). Activity: applications, submissions and the Changes list, by title, outlet, status and who changed it. Also projects, jobs, applications and events. Clear it from the banner it shows." },
      {
        term: "Notifications (the bell)",
        text: "Deadlines coming up, new rounds, new matching jobs and your daily Focus nudge. The number shows how many are unread.",
      },
      { term: "Mac notifications", text: "Off unless you turn them on in Settings → Notifications. When on, what arrives is gathered into one: at most one an hour, or one a day from 9am. Anything you have already read in the app is left out." },
    ],
  },
  {
    id: "imports",
    label: "Import & share",
    section: "projects",
    title: "Bringing work in and sharing it",
    intro:
      "Settings → Import brings in projects and past submissions from a file anywhere on your Mac. Settings → Share with another user saves your projects as a file someone else can import.",
    items: [
      {
        term: "Import chosen files",
        text: "In Settings → Import, pick one or more .csv or .json files and press Import chosen files. You get one line back, like “12 added, 30 skipped, 3 need a title”. Anything already in the app is skipped, and a newer file brings statuses up to date.",
      },
      {
        term: "Film details from FilmFreeway",
        text: "FilmFreeway's submissions export has no synopsis, logline, genre or runtime. Open a film project and press Fetch film details there (or do every film at once in Settings → Import) with your public profile address (filmfreeway.com/YourName). Or save a film's page (File → Save Page As) and pick that .html file. Blank details are filled in; anything you wrote stays.",
      },
      {
        term: "Submittable",
        text: "On Submittable, open My Submissions, clear any filters and press the Download icon. Pick that .csv. Your submissions appear under each project's Applications & submissions.",
      },
      {
        term: "FilmFreeway",
        text: "FilmFreeway doesn't give filmmakers an export, so keep a sheet with a row per festival submission (Project, Festival and Status columns). Start a FilmFreeway sheet puts a blank one in your Imports folder; fill it in Numbers or Excel, save it as CSV (Excel files are refused) and import it.",
      },
      {
        term: "Imports folder",
        text: "Files left in Documents → Total Submission → Imports are read each time you press Import lists, which suits a sheet you keep updating. Show in Finder opens it.",
      },
      {
        term: "Share with another user",
        text: "Tick the kinds of work to send, such as films or stories, or save everything. Submission history goes too if ticked; private notes only if you tick that box. Attached files, applications and settings stay on this Mac.",
      },
      {
        term: "Importing a share file",
        text: "Choose a share file someone sent you in the same card. New projects are added; a project you already have only gains submissions it lacks, so importing twice is safe.",
      },
      {
        term: "Other lists",
        text: "Projects and submissions kept as JSON can come in too. The README in the Imports folder shows the format.",
      },
    ],
  },
  {
    id: "sync",
    label: "Sync",
    section: "settings",
    title: "Using two Macs",
    intro:
      "Sync keeps your projects, submissions, applications, notes, answer bank, attached files, starred jobs, Focus choices and preferences the same on more than one Mac, through a folder that iCloud Drive, Dropbox or similar already keeps in step.",
    items: [
      { term: "Turn it on", text: "Settings → Sync between computers. Press Choose… and pick (or create) the shared folder, then do the same on the other Mac." },
      { term: "“macOS needs your OK”", text: "iCloud Drive, Documents and Desktop are private on a Mac until an app is let in. Choosing the folder with Choose… usually settles it. If not, Settings shows buttons for System Settings → Privacy & Security → Files & Folders (or Full Disk Access); switch Total Submission on there, quit and reopen the app, and turn sync on again. After an app update macOS can ask again. A folder outside iCloud Drive, such as in Dropbox, never needs this." },
      { term: "When it syncs", text: "Every five minutes, or straight away with Sync now." },
      { term: "If both changed", text: "The later edit wins." },
      { term: "Attached files", text: "Their contents are copied into a files folder inside the shared folder, so big files take a moment to appear on the other Mac." },
      { term: "What stays put", text: "Jobs and events the app finds by itself, API keys and the database file stay on each Mac. Both Macs need the same version of the app." },
    ],
  },
  {
    id: "shared-projects",
    label: "Shared projects",
    section: "settings",
    title: "Working on one project with someone else",
    intro:
      "Two people, each in their own copy of the app, can work on one project through a folder that iCloud Drive, Dropbox or similar keeps in step. There is no server, and your database never goes in the folder.",
    items: [
      { term: "Start", text: "Open the project (or an application, if it isn't under a project) and click Share with someone. The app makes a folder for it in iCloud Drive (or Dropbox) and opens it in Finder. Right-click it, Share, Share Folder, and send it with the note the app wrote for you. The app can't send the invitation itself: iCloud Drive and Dropbox only allow that from Finder, with your own account." },
      { term: "Share with a code", text: "The simplest way, with no folder, no account and no server. Click Share with a code on the project or application: the app shows a code like TS-7AAT-APN4-ZEQF-YVJT-TTYH. Send it by Messages or Mail. The other person pastes it under Projects → Have a share code (or Settings → Join a shared project) and the two apps connect directly and merge. The code works once and expires after a day; your app has to be open and online while they join. After that the apps reconnect by themselves, with no code, and changes sync within a couple of minutes whenever both are open. Stop sharing forgets the pairing. The connection is encrypted and goes straight between the two Macs; a public peer-finding network (Hyperswarm) only helps them find each other, and it is only used while something is shared this way. Some office or university networks block direct connections: use an update file there." },
      { term: "Share by update file", text: "No folder and no account. Click Share by update file instead, then Send update: the app makes a small .tsshare file with your side of it. Send it by Messages, Mail or AirDrop. When they open it (double-click it, or Settings → Join → I was sent an update file) they join, and they send theirs back the same way. Opening an update merges it: if you both changed the same thing, the app asks which to keep, as with a folder. You don't both need to be online, and nothing leaves your Mac except the file you send. Attached files go inside the file up to about 40 MB; past that they are left out." },
      { term: "Join", text: "Accept the invitation. Within a minute the app notices the folder, and Projects (and Settings) show a banner: \"… was shared with you\", with a Join button. One click. Not interested? \"Not now\" hides it; it stays listed in Settings → Join a shared project, where \"Show again\" brings the banner back. If it doesn't show, Settings → Join a shared project lets you paste the folder's location." },
      { term: "What travels", text: "A project: its submissions, its applications with their checklists and answers, its notes and its attached files. An application shared on its own: its checklist, answers and attached files. Your other projects, your answer bank, settings and keys stay on your Mac." },
      { term: "If you both changed the same thing", text: "Nothing is overwritten. The project page lists it with both versions side by side and you choose Keep mine or Use theirs. Your choice reaches the other person, who isn't asked again. Changes to different things merge quietly." },
      { term: "Timing", text: "Every two minutes, or straight away with Sync now. It can be a few minutes behind if the folder service is slow." },
      { term: "Stop", text: "Stop sharing on the project page. The project, its data and the folder stay as they are." },
    ],
  },
  {
    id: "look",
    label: "Calm / loud",
    section: "research",
    title: "Calm or loud",
    intro: "The switch at the top right changes how the whole app looks. It changes nothing else.",
    items: [
      { term: "Loud", text: "Poster-style headers, thick outlines and the scrolling tape. This is the default." },
      { term: "Calm", text: "Quieter grey panels with small coloured lights, for days when loud is too much." },
      { term: "Flip it", text: "Press the switch. The app remembers your choice." },
      { term: "Dark mode", text: "Both looks also come in dark. By default the app matches your computer and switches when it does. To force light or dark, go to Settings → Appearance (Match system, Light or Dark). Loud keeps its poster style in dark, with light outlines instead of black." },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    section: "settings",
    title: "Settings",
    intro: "Choices save as you make them, with a small “saved” note in the corner; there is no Save button. Typed boxes save a moment after you stop, or when you leave them. Adding things, importing, API keys and the sync folder still have their own buttons. Four groups: You, Jobs and events, Data and Automation, with a shortcut to each at the top.",
    items: [
      {
        term: "You",
        text: "Your profile, appearance, celebration, money and dates, and notifications.",
      },
      {
        term: "Data",
        text: "Where your data lives, backups, sync between computers, documents, import and share.",
      },
      {
        term: "Automation",
        text: "AI, the background checks and updates.",
        withoutAi: "The background checks and updates.",
      },
      {
        term: "Notifications",
        text: "Whether the Mac shows notifications (off unless you turn them on) and whether they come at most once an hour or once a day. The bell in the app lists everything either way.",
      },
      {
        term: "Your profile",
        text: "Your art forms, whether you want jobs and the countries you apply in. Run setup again goes through the questions one at a time, with an import from Submittable or FilmFreeway at the end.",
      },
      {
        term: "AI",
        ai: true,
        text: "Optional, and hidden until you add a key of your own: opencode, OpenRouter, Anthropic or any OpenAI-compatible service (set its base URL and model). Keys stay in the macOS keychain. Allow AI calls switches every AI feature off, and the app stops at the monthly cap. Each provider keeps its own model.",
      },
      {
        term: "Sample data",
        text: "Load sample data fills the app with clearly made-up projects, applications, calls, jobs and events, so you can look around before adding your own. A yellow banner shows while they are there. Clear sample data (on the banner or here) removes exactly those items and nothing you made. Sample items never sync to other computers, never go into a share file and are never matched by an import. An application you start from a sample call is cleared with it. You can also load it at the end of first-run setup.",
      },
      { term: "Data folder", text: "Where the database and your documents are kept on this Mac." },
      { term: "Backup", text: "Back up now makes one dated file with everything: projects, applications, notes, answers, settings, attached files and saved pages. It goes to the folder you choose (by default Documents → Total Submission → Backups; iCloud Drive is fine) and runs in the background. Turn on the weekly option to have it done for you, and choose how many to keep. Restore… replaces everything in the app with a backup after you confirm, and saves your current data first as a safety copy. API keys stay in the keychain and are not in the file. A database-only snapshot is also kept every night for 14 days inside the data folder." },
      { term: "Job search and Events", text: "What the Jobs and Events sections look for." },
      {
        term: "My places",
        text: "Add your own city or region with links to job boards, funders, training and event listings. A link with an RSS, Atom or .ics feed is read by the app. It follows robots.txt, and a feed that stops working is marked failing and you get one notification. A link without a feed stays a link. Each place becomes a key in Research, Jobs and Events, and each of those tabs has a small “+ place” chip for adding one without coming here. Packs share places between people: add a ready-made starter pack (US, Nordics, Benelux and France), export yours, or import one (the repository's packs folder has a README). Places sync between your computers like your other preferences. Check a site's terms before adding it.",
      },
      { term: "Import and Share", text: "Bring in Submittable, FilmFreeway and other lists, or share projects with another user. See the Import & share topic." },
      { term: "Background checks", text: "Each automatic check, how often it runs and when it last ran." },
    ],
  },
  {
    id: "mac",
    label: "Mac app",
    section: "settings",
    title: "The Mac app",
    intro: "The app runs in its own window and keeps going in the background when the window is closed, like most Mac apps. Click its Dock icon to bring the window back.",
    items: [
      { term: "⌘1 – ⌘7", text: "Jump between the sections, numbered as on the keys at the top, so Planning is ⌘1. If you hide Jobs, the rest are renumbered. Events has no number: it is the calendar icon at the top right." },
      { term: "⌘[ and ⌘]", text: "Go back and forward." },
      { term: "⌘,", text: "Open Settings." },
      { term: "⌘K", text: "Search the current tab (Focus and Settings too)." },
      { term: "?", text: "Open this help from anywhere." },
      {
        term: "App menu",
        text: "Open at Login, Check for Updates…, Install Update… (when there is one), Report a Problem… and Quit are in the Total Submission menu at the top of the screen; Restart Server and Open Data Folder are under File. Quit (⌘Q) is what stops the app and its scheduled checks. The app also looks for a new version about once a week and tells you quietly; it never installs without your say-so, and keeps your data. Turn the weekly look off in Settings → Updates.",
      },
      {
        term: "About",
        text: "Built by dbspin, with help from Claude. Free for noncommercial use under the PolyForm Noncommercial License; commercial use needs the owner's permission.",
      },
    ],
  },
  {
    id: "about",
    label: "About",
    section: "settings",
    title: "About this app: status and disclaimer",
    intro:
      "Please read this once. It is also shown the first time the app opens, and lives in Settings \u2192 Status and disclaimer.",
    items: [
      ...DISCLAIMER_POINTS,
      {
        term: "Made by",
        text: "Made by Gareth Stack, with help from Claude.",
        link: { label: "garethstack.com", href: "https://garethstack.com" },
      },
      {
        term: "Report a problem",
        text: "The button at the bottom of this panel (and Report a Problem in the app menu) opens a new issue on GitHub in your browser. It fills in only the app version and your macOS version. Nothing is sent until you press Submit on GitHub, you can edit or delete any of it first, and you need a free GitHub account. Don't paste anything private into an issue: they are public.",
      },
    ],
  },
];

/** Which topic the panel opens on for a given page. */
export function topicForPath(pathname: string): string {
  const first = pathname.split("/")[1] ?? "";
  if (["focus", "research", "projects", "jobs", "apply", "todo", "events", "activity", "settings"].includes(first)) return first;
  if (first === "notifications") return "inbox";
  return "start";
}
