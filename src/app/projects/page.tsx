import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { DeleteProjectButton } from "@/components/delete-project-button";
import { JoinByCodeForm } from "@/components/join-by-code-form";
import { SharedInvites } from "@/components/shared-invites";
import { ProjectMarks } from "@/components/project-marks";
import { RememberProjectsView } from "@/components/remember-projects-view";
import { PROJECTS_VIEW_COOKIE } from "@/lib/projects-view";
import { createProjectAction, deleteProjectAction, projectDeletionImpactAction, renameProjectAction } from "@/server/actions";
import { projectMarks, projectOverview } from "@/server/queries";
import { latestSubmissionsFor, listProjectCards } from "@/server/projects/service";
import {
  PROJECT_CATEGORIES,
  PROJECT_FORMAT_GROUPS,
  PROJECT_FORMAT_LABELS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  categoryOfFormat,
  formatsInCategory,
  normalizeCategoryKey,
  isBareNumberTitle,
  hasBudgetTarget,
} from "@/server/projects/constants";

export const dynamic = "force-dynamic";

/** How many cards or rows show before "Show more". Thousands of cards made the page crawl. */
const PAGE_SIZE = 60;
/** Only this many untitled imports are listed at once; each one renamed brings the next. */
const NEED_TITLE_SHOWN = 24;

const STAGES = PROJECT_STAGES.map((value) => ({ value, label: PROJECT_STAGE_LABELS[value] }));

// In category order, so the menu reads film, writing, stage, audio, fine art.
const FORMATS = PROJECT_FORMAT_GROUPS.flatMap((group) => group.formats).map((value) => ({
  value,
  label: PROJECT_FORMAT_LABELS[value],
}));

const FORMAT_LABELS: Record<string, string> = PROJECT_FORMAT_LABELS;

const fieldClass =
  "w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; category?: string; format?: string; view?: string; q?: string; shared?: string; limit?: string }>;
}) {
  const fmt = getFormatPrefs();
  const params = await searchParams;
  // A bare /projects (the sidebar link, the back link in a project) restores the last view.
  if (!params.stage && !params.category && !params.view && !params.q) {
    const saved = (await cookies()).get(PROJECTS_VIEW_COOKIE)?.value;
    if (saved) {
      const parts = new URLSearchParams(decodeURIComponent(saved));
      const savedCategory = normalizeCategoryKey(parts.get("category"));
      const savedFormat = parts.get("format");
      const savedView = parts.get("view");
      const savedStage = STAGES.find((stage) => stage.value === parts.get("stage"))?.value ?? null;
      const keepCategory = PROJECT_CATEGORIES.some((c) => c.key === savedCategory) ? savedCategory : null;
      const keepList = savedView === "list";
      if (keepCategory || keepList || savedStage) {
        const next = new URLSearchParams();
        if (savedStage) next.set("stage", savedStage);
        if (keepCategory) next.set("category", keepCategory);
        if (keepCategory && savedFormat && formatsInCategory(keepCategory).includes(savedFormat as never)) {
          next.set("format", savedFormat);
        }
        if (keepList) next.set("view", "list");
        redirect(`/projects?${next.toString()}`);
      }
    }
  }
  const stageFilter = STAGES.find((stage) => stage.value === params.stage) ?? null;
  const categoryKey = normalizeCategoryKey(params.category);
  const category = PROJECT_CATEGORIES.find((c) => c.key === categoryKey) ?? null;
  const subFormats = category ? formatsInCategory(category.key) : [];
  const formatFilter = subFormats.find((f) => f === params.format) ?? null;
  const listView = params.view === "list";
  const allProjects = listProjectCards();
  const marks = projectMarks();
  const q = params.q?.trim() ?? "";
  const needle = q.toLowerCase();
  const inCategory = (format: string) =>
    (!category || categoryOfFormat(format) === category.key) && (!formatFilter || format === formatFilter);
  const matches = (title: string, format: string, stage: string) =>
    !needle || `${title} ${format} ${PROJECT_STAGE_LABELS[stage as keyof typeof PROJECT_STAGE_LABELS] ?? stage}`.toLowerCase().includes(needle);
  // The stage counts and cards follow the category toggle.
  const projects = allProjects.filter((project) => inCategory(project.format));
  // The list view's counts are only worked out when that view is open.
  const overview = listView ? projectOverview().filter((row) => inCategory(row.format)) : [];
  const allRows = (stageFilter ? overview.filter((row) => row.stage === stageFilter.value) : overview).filter((row) =>
    matches(row.title, row.format, row.stage),
  );
  const allCards = (stageFilter ? projects.filter((project) => project.stage === stageFilter.value) : projects).filter(
    (project) => matches(project.title, project.format, project.stage),
  );
  const limit = Math.max(PAGE_SIZE, Math.min(Number.parseInt(params.limit ?? "", 10) || PAGE_SIZE, 100000));
  const rows = allRows.slice(0, limit);
  const cards = allCards.slice(0, limit);
  const shownCount = listView ? rows.length : cards.length;
  const totalCount = listView ? allRows.length : allCards.length;
  const active = projects.filter((project) => project.status === "active");
  const needTitle = allProjects.filter((project) => isBareNumberTitle(project.title));

  const href = (next: { stage?: string | null; category?: string | null; format?: string | null; view?: string | null }) => {
    const q = new URLSearchParams();
    const stage = next.stage === undefined ? stageFilter?.value : next.stage;
    const cat = next.category === undefined ? category?.key : next.category;
    const view = next.view === undefined ? (listView ? "list" : null) : next.view;
    if (stage) q.set("stage", stage);
    q.set("category", cat ?? "all");
    // Picking another kind of work drops the subcategory; otherwise keep it.
    const sub = next.format !== undefined ? next.format : next.category !== undefined ? null : formatFilter;
    if (cat && sub) q.set("format", sub);
    q.set("view", view ?? "cards");
    if (needle) q.set("q", params.q?.trim() ?? "");
    const text = q.toString();
    return `/projects?${text}`;
  };
  const moreHref = `${href({})}&limit=${limit + PAGE_SIZE}`;
  const formatCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  for (const project of allProjects) {
    formatCounts.set(project.format, (formatCounts.get(project.format) ?? 0) + 1);
    const key = categoryOfFormat(project.format);
    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
  }
  const countIn = (key: string | null) => (key ? (categoryCounts.get(key) ?? 0) : allProjects.length);
  const stageCounts = new Map<string, number>();
  for (const project of projects) stageCounts.set(project.stage, (stageCounts.get(project.stage) ?? 0) + 1);
  const firstSends = latestSubmissionsFor(needTitle.slice(0, NEED_TITLE_SHOWN).map((project) => project.id));

  return (
    <div className="space-y-8">
      <SharedInvites message={params.shared} back="/projects" />
      <JoinByCodeForm back="/projects" compact />
      <RememberProjectsView category={category?.key ?? "all"} format={formatFilter ?? ""} stage={stageFilter?.value ?? ""} view={listView ? "list" : "cards"} />
      <header className="max-w-2xl">
        <p className="eyebrow" data-section="projects" />
        <h1 className="font-serif text-3xl leading-tight text-ink">Projects</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">The work itself</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {projects.length === 0
            ? "Each project keeps its logline, script, treatment and budget in one place, and knows which schemes it fits."
            : `${active.length} active of ${projects.length}. Files are versioned and hashed, so you always know which draft went where.`}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by kind of work" className="flex flex-wrap gap-1.5">
          {[{ key: null, label: "All" }, ...PROJECT_CATEGORIES].map((item) => {
            const selected = (category?.key ?? null) === item.key;
            return (
              <Link
                key={item.key ?? "all"}
                href={href({ category: item.key })}
                aria-current={selected ? "true" : undefined}
                data-tip={item.key ? `Show only ${item.label.toLowerCase()} projects` : "Show every kind of project"}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                  selected ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-soft hover:border-ink hover:text-ink",
                )}
              >
                {item.label} <span className="readout ml-1 text-[11px] opacity-70">{countIn(item.key)}</span>
              </Link>
            );
          })}
        </nav>
        <nav aria-label="Layout" className="flex gap-1.5 text-[12px]">
          {[
            { key: null, label: "Cards", tip: "Show projects as cards" },
            { key: "list", label: "List", tip: "Show projects as a table with counts" },
          ].map((item) => (
            <Link
              key={item.label}
              href={href({ view: item.key })}
              aria-current={(listView ? "list" : null) === item.key ? "true" : undefined}
              data-tip={item.tip}
              className={cn(
                "rounded-md border px-2.5 py-1 transition-colors",
                (listView ? "list" : null) === item.key ? "border-ink bg-surface-muted text-ink" : "border-line text-ink-soft hover:border-ink",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

        {category && subFormats.length > 1 ? (
          <nav aria-label={`Filter ${category.label.toLowerCase()} by type`} className="quiet-current -mt-4 flex flex-wrap gap-1.5">
            {[{ key: null, label: `All ${category.label.toLowerCase()}` }, ...subFormats.map((f) => ({ key: f as string, label: PROJECT_FORMAT_LABELS[f] }))].map((item) => {
              const selected = formatFilter === item.key;
              const count = item.key ? (formatCounts.get(item.key) ?? 0) : countIn(category.key);
              return (
                <Link
                  key={item.key ?? "all"}
                  href={href({ format: item.key })}
                  aria-current={selected ? "true" : undefined}
                  data-tip={item.key ? `Show only ${item.label.toLowerCase()} projects` : `Show every kind of ${category.label.toLowerCase()} project`}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-[12px] transition-colors",
                    selected ? "border-ink bg-surface text-ink" : "border-line bg-surface text-ink-soft hover:border-ink hover:text-ink",
                  )}
                >
                  {item.label} <span className="readout ml-1 text-[11px] opacity-70">{count}</span>
                </Link>
              );
            })}
          </nav>
        ) : null}

      {needTitle.length > 0 ? (
        <section className="card border-dashed p-4" aria-label="Projects that need a title">
          <h2 className="font-serif text-sm font-semibold text-ink">
            {needTitle.length} {needTitle.length === 1 ? "project has" : "projects have"} only a number as a title
          </h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            Submittable's export gave only these numbers, so the app can't know the real titles. Type each one and press
            Enter; its submissions stay with it.
          </p>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {needTitle.slice(0, NEED_TITLE_SHOWN).map((project) => {
              const first = firstSends.get(project.id);
              return (
                <li key={project.id}>
                  <div className="flex items-center gap-2">
                  <form action={renameProjectAction} className="flex flex-1 items-center gap-2">
                    <input type="hidden" name="id" value={project.id} />
                    <input
                      name="title"
                      required
                      placeholder={`Real title for “${project.title}”`}
                      aria-label={`Real title for ${project.title}`}
                      className={fieldClass}
                    />
                    <button
                      type="submit"
                      data-tip="Save this title"
                      className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-accent-strong"
                    >
                      Rename
                    </button>
                  </form>
                    <DeleteProjectButton
                      id={project.id}
                      title={project.title}
                      loadImpact={projectDeletionImpactAction}
                      action={deleteProjectAction}
                    />
                  </div>
                  {first ? (
                    <p className="mt-1 text-[11px] text-ink-faint">
                      Sent to {first.outlet}
                      {first.submittedAt ? ` on ${first.submittedAt.toISOString().slice(0, 10)}` : ""}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {needTitle.length > NEED_TITLE_SHOWN ? (
            <p className="mt-2 text-[11.5px] text-ink-faint">
              Showing the first {NEED_TITLE_SHOWN}; the rest appear as these get titles.
            </p>
          ) : null}
        </section>
      ) : null}

      <nav aria-label="Filter by stage" className="quiet-current grid gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {STAGES.map((stage) => {
          const total = stageCounts.get(stage.value) ?? 0;
          const selected = stageFilter?.value === stage.value;
          return (
            <Link
              key={stage.value}
              href={href({ stage: selected ? null : stage.value })}
              aria-current={selected ? "true" : undefined}
              data-tip={selected ? "Show every stage" : `Show only ${stage.label.toLowerCase()}`}
              className="card flex flex-col gap-2 p-2.5 transition-colors hover:border-ink"
            >
              <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-ink-soft">
                <span aria-hidden className={cn("led", total > 0 ? "bg-cobalt" : "bg-line")} />
                {stage.label}
              </span>
              <span className={cn("readout text-2xl leading-none", total > 0 ? "text-ink" : "text-ink-faint/60")}>
                {String(total).padStart(2, "0")}
              </span>
            </Link>
          );
        })}
      </nav>

      {stageFilter ? (
        <div className="flex items-center gap-3 text-[12.5px] text-ink-soft">
          <span>
            Showing {allCards.length} {allCards.length === 1 ? "project" : "projects"} at{" "}
            <span className="font-medium text-ink">{stageFilter.label}</span>
          </span>
          <Link
            href={href({ stage: null })}
            className="rounded-md border border-line px-2 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            Show all
          </Link>
        </div>
      ) : null}

      {listView && projects.length > 0 ? (
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-surface-muted text-[10.5px] uppercase tracking-wide text-ink-faint">
                <th className="px-3 py-2 text-left font-medium">Project</th>
                <th className="px-3 py-2 text-left font-medium">Format</th>
                <th className="px-3 py-2 text-left font-medium">Stage</th>
                <th className="px-3 py-2 text-right font-medium">Applications</th>
                <th className="px-3 py-2 text-right font-medium">Submissions</th>
                <th className="px-3 py-2 text-right font-medium">Schemes</th>
                <th className="w-10 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-ink-soft">
                    {q ? `Nothing matches “${q}”.` : "Nothing at this stage yet."}
                  </td>
                </tr>
              ) : null}
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2">
                    <Link href={`/projects/${row.id}`} className="text-ink hover:underline">
                      {row.title}
                    </Link>{" "}
                    <ProjectMarks mark={marks.get(row.id)} />
                  </td>
                  <td className="px-3 py-2 text-ink-soft">
                    {FORMAT_LABELS[row.format] ?? row.format}
                  </td>
                  <td className="px-3 py-2 text-ink-soft">
                    {STAGES.find((stage) => stage.value === row.stage)?.label ?? row.stage}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-soft">
                    {row.applications}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-soft">
                    {row.submissions}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-soft">{row.links}</td>
                  <td className="px-3 py-2 text-right">
                    <DeleteProjectButton
                      id={row.id}
                      title={row.title}
                      loadImpact={projectDeletionImpactAction}
                      action={deleteProjectAction}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {projects.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <p className="font-serif text-lg text-ink">No projects yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
            Add one above. You will get a home for the script and budget, and this project will start
            matching schemes in Research.
          </p>
        </div>
      ) : listView ? null : cards.length === 0 ? (
        <p className="text-[12.5px] text-ink-soft">Nothing here yet.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((project) => (
            <li key={project.id} className="relative">
              <Link
                href={`/projects/${project.id}`}
                className="card flex h-full flex-col gap-2 p-4 transition-colors hover:border-line-strong"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-serif text-[15px] font-semibold leading-snug text-ink">
                    {project.title}
                  </h2>
                  <span className="shrink-0 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-soft">
                    {PROJECT_STAGE_LABELS[project.stage]}
                  </span>
                </div>
                <p className="line-clamp-2 text-[12.5px] leading-relaxed text-ink-soft">
                  {project.logline ?? "No logline yet."}
                </p>
                <p className="mt-auto text-[10.5px] uppercase tracking-wide text-ink-faint">
                  {FORMAT_LABELS[project.format] ?? project.format}
                  {project.budgetTarget && hasBudgetTarget(project.format)
                    ? ` · ${fmtMoney(project.budgetTarget, fmt)}`
                    : ""}{" "}
                  <ProjectMarks mark={marks.get(project.id)} />
                </p>
              </Link>
              <DeleteProjectButton
                id={project.id}
                title={project.title}
                loadImpact={projectDeletionImpactAction}
                action={deleteProjectAction}
                className="absolute bottom-3 right-3"
              />
            </li>
          ))}
        </ul>
      )}


      {shownCount < totalCount ? (
        <div className="flex items-center justify-center gap-3 text-[12.5px] text-ink-soft">
          <span>
            Showing {shownCount} of {totalCount}
          </span>
          <Link
            href={moreHref}
            data-tip="Show the next batch of projects"
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:border-ink"
          >
            Show {Math.min(PAGE_SIZE, totalCount - shownCount)} more
          </Link>
        </div>
      ) : null}

      <section className="card p-4">
        <h2 className="flex items-center gap-1.5 font-serif text-sm font-semibold text-ink">
          <Plus className="size-3.5" /> New project
        </h2>
        <form action={createProjectAction} className="mt-3 grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto]">
          <input name="title" required placeholder="Working title" className={fieldClass} />
          <select name="format" defaultValue="feature" aria-label="Format" className={fieldClass}>
            {FORMATS.map((format) => (
              <option key={format.value} value={format.value}>
                {format.label}
              </option>
            ))}
          </select>
          <select name="stage" defaultValue="idea" aria-label="Stage" className={fieldClass}>
            {STAGES.map((stage) => (
              <option key={stage.value} value={stage.value}>
                {stage.label}
              </option>
            ))}
          </select>
          <button
            data-tip="Add this project. You can fill in the rest on its page"
            type="submit"
            className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
          >
            Add
          </button>
          <input
            name="logline"
            placeholder="One-line logline (optional)"
            className={cn(fieldClass, "md:col-span-4")}
          />
        </form>
      </section>

    </div>
  );
}