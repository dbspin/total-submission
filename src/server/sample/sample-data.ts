import { count, like, not, type AnyColumn, type SQL } from "drizzle-orm";

import { getDb, getSqlite } from "../db";
import {
  applicationRequirements,
  applications,
  events,
  jobs,
  opportunities,
  projectSubmissions,
  projects,
  researchNotes,
  sources,
} from "../db/schema";
import { fingerprintJob } from "../jobs/normalise";

/**
 * Sample data: a clearly fictional set of projects, applications, calls, jobs
 * and events so a new person can look around a populated app.
 *
 * Every sample row has an id starting with `sample-`. That one rule is the whole
 * tagging scheme (no migration): "clear" deletes exactly those ids, and sync,
 * sharing and the importers all skip them. Nothing here uses a real person,
 * email address, organisation or film title.
 */
export const SAMPLE_PREFIX = "sample-";

/** SQL: true for rows that are not sample rows. */
export function notSample(column: AnyColumn): SQL {
  return not(like(column, `${SAMPLE_PREFIX}%`));
}

export function isSampleId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(SAMPLE_PREFIX);
}

const DAY = 86_400_000;

export function sampleDataLoaded(): boolean {
  try {
    return (
      (getDb()
        .select({ value: count() })
        .from(projects)
        .where(like(projects.id, `${SAMPLE_PREFIX}%`))
        .get()?.value ?? 0) > 0 ||
      (getDb()
        .select({ value: count() })
        .from(sources)
        .where(like(sources.id, `${SAMPLE_PREFIX}%`))
        .get()?.value ?? 0) > 0
    );
  } catch {
    return false;
  }
}

/** Adds the sample rows. Safe to run twice: rows are keyed by fixed ids. */
export function loadSampleData(now = new Date()): void {
  const db = getDb();
  const t = now.getTime();
  const at = (days: number) => new Date(t + days * DAY);

  db.transaction((tx) => {
    // Disabled, with no adapter: no check ever touches the sample rows.
    tx.insert(sources)
      .values([
        {
          id: "sample-source-arts",
          name: "Example Arts Council (sample)",
          kind: "funder",
          disciplines: ["film", "literature", "visual", "music", "theatre"],
          country: "IE",
          url: "https://example.com/arts-council",
          description: "Fictional funder used by the sample data.",
          enabled: false,
        },
        {
          id: "sample-source-jobs",
          name: "Example Jobs Board (sample)",
          kind: "job_board",
          disciplines: ["multidisciplinary"],
          country: "IE",
          url: "https://example.com/jobs",
          description: "Fictional job board used by the sample data.",
          enabled: false,
        },
        {
          id: "sample-source-events",
          name: "Example What's On (sample)",
          kind: "event_listing",
          disciplines: ["multidisciplinary"],
          country: "IE",
          url: "https://example.com/whats-on",
          description: "Fictional listings used by the sample data.",
          enabled: false,
        },
      ])
      .onConflictDoNothing()
      .run();

    tx.insert(opportunities)
      .values([
        {
          id: "sample-opp-short-film",
          sourceId: "sample-source-arts",
          title: "Example Short Film Award (sample)",
          kind: "scheme",
          disciplines: ["film", "documentary", "animation"],
          summary: "A made-up award for short films, to show how a call looks.",
          amountMin: 5000,
          amountMax: 20000,
          url: "https://example.com/arts-council/short-film-award",
          status: "open",
          closesAt: at(21),
          deadlineNote: "5pm",
        },
        {
          id: "sample-opp-writers-bursary",
          sourceId: "sample-source-arts",
          title: "Example Writers' Bursary (sample)",
          kind: "scheme",
          disciplines: ["literature", "fiction", "poetry", "nonfiction"],
          summary: "A made-up bursary for writers.",
          amountMin: 3000,
          amountMax: 10000,
          url: "https://example.com/arts-council/writers-bursary",
          status: "open",
          closesAt: at(9),
        },
        {
          id: "sample-opp-residency",
          sourceId: "sample-source-arts",
          title: "Example Harbour Residency (sample)",
          kind: "residency",
          disciplines: ["visual", "multidisciplinary", "music"],
          summary: "A made-up two-month residency.",
          url: "https://example.com/arts-council/harbour-residency",
          status: "open",
          closesAt: at(45),
        },
        {
          id: "sample-opp-open-call",
          sourceId: "sample-source-arts",
          title: "Example Festival Open Call (sample)",
          kind: "open_call",
          disciplines: ["film", "theatre", "multidisciplinary"],
          summary: "A made-up festival call, always open.",
          url: "https://example.com/arts-council/festival-open-call",
          status: "rolling",
        },
      ])
      .onConflictDoNothing()
      .run();

    const jobRows = [
      {
        id: "sample-job-editor",
        title: "Assistant Editor (sample)",
        employer: "Example Films",
        country: "IE",
        city: "Dublin",
        category: "film",
        days: 14,
      },
      {
        id: "sample-job-producer",
        title: "Production Coordinator (sample)",
        employer: "Sample Pictures Ltd",
        country: "IE",
        city: "Dublin",
        category: "film",
        days: 20,
      },
      {
        id: "sample-job-arts-officer",
        title: "Arts Officer (sample)",
        employer: "Example Council",
        country: "DE",
        city: "Berlin",
        category: "arts",
        days: 30,
      },
    ] as const;
    for (const job of jobRows) {
      tx.insert(jobs)
        .values({
          id: job.id,
          sourceId: "sample-source-jobs",
          fingerprint: `${SAMPLE_PREFIX}${fingerprintJob(job.employer, job.title, job.country, job.city)}`,
          title: job.title,
          employer: job.employer,
          url: `https://example.com/jobs/${job.id}`,
          country: job.country,
          city: job.city,
          contractType: "contract",
          boardFocus: "arts",
          postedAt: at(-2),
          expiresAt: at(job.days),
          descriptionMd: "A made-up job advert, here only to show the page.",
          matchScore: 70,
          matchReasons: ["sample data"],
        })
        .onConflictDoNothing()
        .run();
    }

    const eventRows = [
      { id: "sample-event-screening", title: "Example Shorts Night (sample)", city: "dublin", venue: "Sample Cinema", kind: "film", days: 5 },
      { id: "sample-event-gallery", title: "Example Gallery Late (sample)", city: "dublin", venue: "Imaginary Gallery", kind: "art", days: 8 },
      { id: "sample-event-reading", title: "Example Poetry Evening (sample)", city: "berlin", venue: "Made-up Books", kind: "words", days: 6 },
    ] as const;
    for (const event of eventRows) {
      tx.insert(events)
        .values({
          id: event.id,
          sourceId: "sample-source-events",
          fingerprint: `${SAMPLE_PREFIX}${event.id}`,
          city: event.city,
          title: event.title,
          url: `https://example.com/whats-on/${event.id}`,
          venue: event.venue,
          summary: "A made-up event, here only to show the page.",
          kind: event.kind,
          startsAt: at(event.days),
          free: true,
          score: 60,
          scoreReasons: ["sample data"],
        })
        .onConflictDoNothing()
        .run();
    }

    tx.insert(projects)
      .values([
        {
          id: "sample-project-lighthouse",
          title: "The Example Lighthouse (sample)",
          format: "short",
          disciplines: ["film"],
          logline: "A made-up short film about a keeper who has run out of things to keep.",
          stage: "development",
          castCrew: [
            { role: "Director", name: "Alex Example" },
            { role: "Producer", name: "Sam Sample" },
          ],
        },
        {
          id: "sample-project-pamphlet",
          title: "Sample Pamphlet of Weather (sample)",
          format: "poetry_collection",
          disciplines: ["poetry"],
          logline: "A made-up poetry pamphlet, here to show the Projects page.",
          stage: "revisions",
        },
        {
          id: "sample-project-novel",
          title: "A Novel of Nothing in Particular (sample)",
          format: "novel",
          disciplines: ["fiction"],
          logline: "A made-up novel, drafted in the sample data only.",
          stage: "drafting",
        },
      ])
      .onConflictDoNothing()
      .run();

    tx.insert(projectSubmissions)
      .values([
        {
          id: "sample-sub-1",
          projectId: "sample-project-lighthouse",
          outlet: "Example Film Festival",
          kind: "festival",
          status: "sent",
          submittedAt: at(-12),
        },
        {
          id: "sample-sub-2",
          projectId: "sample-project-pamphlet",
          outlet: "The Imaginary Review",
          kind: "publication",
          status: "rejected",
          submittedAt: at(-60),
          respondedAt: at(-30),
        },
        {
          id: "sample-sub-3",
          projectId: "sample-project-pamphlet",
          outlet: "Sample Poetry Quarterly",
          kind: "publication",
          status: "accepted",
          submittedAt: at(-90),
          respondedAt: at(-40),
        },
      ])
      .onConflictDoNothing()
      .run();

    tx.insert(applications)
      .values([
        {
          id: "sample-app-short-film",
          opportunityId: "sample-opp-short-film",
          subjectKind: "funding",
          organisation: "Example Arts Council (sample)",
          sourceUrl: "https://example.com/arts-council/short-film-award",
          projectId: "sample-project-lighthouse",
          title: "Example Short Film Award (sample)",
          status: "gathering_docs",
          amountRequested: 12000,
          nextActionAt: at(3),
        },
        {
          id: "sample-app-job",
          jobId: "sample-job-editor",
          subjectKind: "job",
          organisation: "Example Films",
          sourceUrl: "https://example.com/jobs/sample-job-editor",
          title: "Assistant Editor (sample)",
          status: "draft",
        },
      ])
      .onConflictDoNothing()
      .run();

    tx.insert(applicationRequirements)
      .values([
        { id: "sample-req-1", applicationId: "sample-app-short-film", label: "Project summary (300 words)", kind: "form_field", status: "done", wordLimit: 300, position: 0 },
        { id: "sample-req-2", applicationId: "sample-app-short-film", label: "Budget", kind: "document", status: "in_progress", position: 1, dueAt: at(14) },
        { id: "sample-req-3", applicationId: "sample-app-short-film", label: "Script or treatment", kind: "document", status: "pending", position: 2 },
        { id: "sample-req-4", applicationId: "sample-app-job", label: "CV", kind: "document", status: "pending", position: 0 },
      ])
      .onConflictDoNothing()
      .run();

    tx.insert(researchNotes)
      .values({
        id: "sample-note-1",
        title: "A sample note (sample)",
        bodyMd: "Notes you write on a call live here. This one is made up.",
        opportunityId: "sample-opp-short-film",
      })
      .onConflictDoNothing()
      .run();
  });
}

/**
 * Removes exactly the sample rows. Child rows go first so nothing depends on
 * cascades, and everything is matched on the `sample-` id prefix, so a project
 * the person made or imported is never touched.
 */
export function clearSampleData(): void {
  const sqlite = getSqlite();
  const pattern = `${SAMPLE_PREFIX}%`;
  const run = sqlite.transaction(() => {
    const del = (table: string, column = "id") =>
      sqlite.prepare(`DELETE FROM ${table} WHERE ${column} LIKE ?`).run(pattern);
    // Rows of the person's own that happen to point at sample rows are detached, not deleted.
    sqlite.prepare(`UPDATE applications SET project_id = NULL WHERE project_id LIKE ? AND id NOT LIKE ?`).run(pattern, pattern);
    sqlite.prepare(`UPDATE research_notes SET project_id = NULL WHERE project_id LIKE ? AND id NOT LIKE ?`).run(pattern, pattern);
    // An application started from a sample call or advert is sample too: its
    // subject is going away, and an application must always have one.
    const fromSample = `(SELECT id FROM applications WHERE id LIKE ? OR opportunity_id LIKE ? OR job_id LIKE ?)`;
    for (const [table, column] of [
      ["application_requirements", "application_id"],
      ["submission_snapshots", "application_id"],
    ] as const) {
      sqlite.prepare(`DELETE FROM ${table} WHERE ${column} IN ${fromSample}`).run(pattern, pattern, pattern);
    }
    del("application_requirements");
    sqlite.prepare(`DELETE FROM applications WHERE id LIKE ? OR opportunity_id LIKE ? OR job_id LIKE ?`).run(pattern, pattern, pattern);
    del("project_submissions");
    del("project_submissions", "project_id");
    del("research_notes");
    del("files", "owner_id");
    del("projects");
    del("jobs");
    del("events");
    del("opportunities");
    del("sources");
    del("focus_log", "subject_id");
    del("notifications", "entity_id");
    // Anything a sample row left in the sync bookkeeping.
    del("sync_tombstones", "row_id");
  });
  run();
}

