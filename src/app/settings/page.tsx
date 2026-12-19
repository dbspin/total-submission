import { eq } from "drizzle-orm";
import { Suspense } from "react";
import { Check, Minus } from "lucide-react";

import { cn } from "@/lib/utils";
import { CelebrationSection } from "@/components/celebration-section";
import { AppearanceSection } from "@/components/appearance-section";
import { AiSpendSection } from "@/components/ai-spend-section";
import { BackupSection } from "@/components/backup-section";
import { DocumentsSection } from "@/components/documents-section";
import { FormatSection } from "@/components/format-section";
import { EventsSection } from "@/components/events-section";
import { JobSearchSection } from "@/components/job-search-section";
import { ProfileSection } from "@/components/profile-section";
import { DISCLAIMER_POINTS, DISCLAIMER_TITLE } from "@/lib/disclaimer";
import { PlacesSection } from "@/components/places-section";
import { SampleDataSection } from "@/components/sample-data-section";
import { ShareSection } from "@/components/share-section";
import { SettingsFilter } from "@/components/settings-filter";
import { SyncSection } from "@/components/sync-section";
import { UpdatesSection } from "@/components/updates-section";
import { getDb } from "@/server/db";
import { dbPath, dataRoot, documentsDir } from "@/server/db/paths";
import { settings } from "@/server/db/schema";
import { schedulerStatus } from "@/server/jobs/scheduler";
import { maskSecret, secretSource } from "@/server/secrets";
import { formatDate } from "@/server/format";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    ai_key_error?: string;
    sync_error?: string;
    import?: string;
    share?: string;
    places?: string;
    profile?: string;
    sample?: string;
  }>;
}) {
  const params = await searchParams;
  const db = getDb();
  const rows = db.select().from(settings).all();
  const map = new Map(rows.map((row) => [row.key, row.value]));

  const cap = map.get("llm.monthly_cap_usd") ?? "2";
  const aiEnabled = map.get("llm.enabled") !== "false";
  const activeProvider = map.get("llm.provider") === "openrouter" ? "openrouter" : "opencode";
  const activeModel =
    map.get(`llm.model_${activeProvider}`) ??
    (map.get("llm.provider") === activeProvider ? map.get("llm.model_extract") : undefined) ??
    "—";

  const keys = (
    [
      { id: "opencode", label: "opencode inference" },
      { id: "openrouter", label: "OpenRouter" },
    ] as const
  ).map((entry) => ({
    ...entry,
    state: secretSource(entry.id),
    preview: maskSecret(entry.id),
  }));

  return (
    <div className="space-y-8" data-settings-root>
      {params.ai_key_error ? (
        <p className="rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
          Key not saved: {params.ai_key_error}
        </p>
      ) : null}
      <header className="max-w-2xl">
        <p className="eyebrow" data-section="settings">Settings</p>
        <h1 className="mt-2 font-serif text-3xl leading-tight text-ink">How this app behaves</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Everything runs on this machine. Nothing is uploaded except the AI requests you explicitly
          trigger.
        </p>
      </header>

      <Suspense fallback={null}>
        <SettingsFilter />
      </Suspense>

      <SettingsGroup title="You" blurb="Who you are and what the app looks for.">
        <ProfileSection params={params} />
        <AppearanceSection />
        <CelebrationSection />
        <FormatSection />

        <section className="card p-5">
          <h2 className="font-serif text-sm font-semibold text-ink">AI</h2>
          <dl className="mt-3 space-y-2.5 text-[13px]">
            <Row label="Status">
              <span className={cn("flex items-center gap-1.5", aiEnabled ? "text-accent-ink" : "text-ink-faint")}>
                {aiEnabled ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}
                {aiEnabled ? "Enabled" : "Disabled"}
              </span>
            </Row>
            <Row label="Provider">
              <span className="text-ink-soft">
                {activeProvider === "openrouter" ? "OpenRouter" : "opencode inference"}
              </span>
            </Row>
            {keys.map((key) => (
              <Row key={key.id} label={`${key.label} key`}>
                {key.state === "missing" ? (
                  <span className="text-amber">Not set — add it below</span>
                ) : (
                  <span className="text-ink-soft">
                    <code className="font-mono text-[12px]">{key.preview}</code>
                    <span className="ml-1.5 text-ink-faint">from {key.state}</span>
                  </span>
                )}
              </Row>
            ))}
            <Row label="Extraction model">
              <code className="font-mono text-[12px] text-ink-soft">{activeModel}</code>
            </Row>
            <Row label="Drafting model">
              <code className="font-mono text-[12px] text-ink-soft">
                {map.get("llm.model_draft") ?? "—"}
              </code>
            </Row>
            <Row label="Monthly cap">
              <span className="text-ink-soft">${cap}.00 — hard stop</span>
            </Row>
          </dl>
          <p className="mt-4 border-t border-line pt-3 text-[12px] leading-relaxed text-ink-faint">
            Scraping is deterministic, so deadlines cost nothing. AI is only used when you ask for
            it — and every call is logged with its exact cost.
          </p>
        </section>

        <JobSearchSection />
        <EventsSection />
      </SettingsGroup>

      <SettingsGroup title="Data" blurb="Where your things live, and how they move between computers and people.">
        <section className="card p-5">
          <h2 className="font-serif text-sm font-semibold text-ink">Data folder</h2>
          <dl className="mt-3 space-y-2.5 text-[13px]">
            <Row label="Data folder">
              <code className="break-all font-mono text-[12px] text-ink-soft">{dataRoot()}</code>
            </Row>
            <Row label="Database">
              <code className="break-all font-mono text-[12px] text-ink-soft">{dbPath()}</code>
            </Row>
            <Row label="Backups">
              <span className="text-ink-faint">Nightly, kept 14 days</span>
            </Row>
            <Row label="Your documents">
              <code className="break-all font-mono text-[12px] text-ink-soft">{documentsDir()}</code>
            </Row>
            <Row label="Other computers">
              <span className="text-ink-faint">See “Sync between computers”</span>
            </Row>
          </dl>
          <p className="mt-4 border-t border-line pt-4 text-[11.5px] leading-relaxed text-ink-faint">
            To move to a new machine for good, copy the whole data folder. To use two at once, set up
            sync below. To start fresh, run{" "}
            <code className="font-mono">npm run db:reset</code>.
          </p>
        </section>

        <SyncSection params={params} />
        <BackupSection />
        <DocumentsSection params={params} />
        <PlacesSection params={params} />
        <ShareSection params={params} />
        <SampleDataSection params={params} />
        <section className="card p-5" id="disclaimer">
          <h2 className="font-serif text-sm font-semibold text-ink">{DISCLAIMER_TITLE}</h2>
          <dl className="mt-3 space-y-2.5 text-[13px]">
            {DISCLAIMER_POINTS.map((point) => (
              <div key={point.term}>
                <dt className="font-semibold text-ink">{point.term}</dt>
                <dd className="mt-0.5 leading-relaxed text-ink-soft">{point.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </SettingsGroup>

      <SettingsGroup title="Automation" blurb="What the app does by itself, and what that costs.">
        <AiSpendSection />
        <section className="card p-5 lg:col-span-2">
          <h2 className="font-serif text-sm font-semibold text-ink">Background checks</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
            These run inside the app — no cron, no extra process. Missed windows are caught up on the
            first check after the machine wakes.
          </p>
          <ul className="mt-3 divide-y divide-line">
            {schedulerStatus().map((job) => (
              <li key={job.name} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="text-ink">{job.label}</span>
                <span className="flex items-center gap-2 text-[12px]">
                  <span className="text-ink-faint">
                    every{" "}
                    {job.everyMs < 3_600_000
                      ? `${Math.round(job.everyMs / 60_000)} min`
                      : `${Math.round(job.everyMs / 3_600_000)}h`}
                  </span>
                  {job.lastStatus === "error" ? (
                    <span className="text-danger">failed</span>
                  ) : (
                    <span className="text-ink-soft">
                      {job.lastRunAt ? formatDate(job.lastRunAt) : "not yet"}
                    </span>
                  )}
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      job.lastStatus === "error"
                        ? "bg-danger"
                        : job.lastStatus
                          ? "bg-accent"
                          : "bg-line-strong",
                    )}
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <UpdatesSection />
      </SettingsGroup>
    </div>
  );
}

function SettingsGroup({
  title,
  blurb,
  children,
}: {
  title: string;
  blurb: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3" data-settings-group>
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-ink pb-1.5">
        <h2 className="font-mono text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">{title}</h2>
        <p className="text-[12.5px] text-ink-faint">{blurb}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
