import { count } from "drizzle-orm";
import { Download, Upload } from "lucide-react";

import { importShareFileAction } from "@/server/actions";
import { getDb } from "@/server/db";
import { projects } from "@/server/db/schema";
import { PROJECT_FORMAT_GROUPS, PROJECT_FORMAT_LABELS } from "@/server/projects/constants";

const buttonClass =
  "flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink";

/**
 * Settings → share projects with another person who uses the app: export one
 * kind of work (films, stories…) or everything as a file, and import theirs.
 */
export function ShareSection({ params }: { params: { share?: string } }) {
  const counts = new Map(
    getDb()
      .select({ format: projects.format, n: count() })
      .from(projects)
      .groupBy(projects.format)
      .all()
      .map((row) => [row.format as string, row.n]),
  );
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const groups = PROJECT_FORMAT_GROUPS.map((group) => ({
    ...group,
    formats: group.formats.filter((format) => (counts.get(format) ?? 0) > 0),
  })).filter((group) => group.formats.length > 0);

  return (
    <section id="share" className="card p-5 lg:col-span-2">
      <h2 className="font-serif text-sm font-semibold text-ink">Share with another user</h2>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
        Save your projects as a file someone else can import into their own copy of Total
        Submission: just one kind of work, such as your films or your stories, or everything. Only
        the projects travel, with their submission history if you tick it; attached files,
        applications and settings stay on this Mac.
      </p>

      {params.share ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          {params.share}
        </p>
      ) : null}

      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <form action="/api/share/export" method="get" className="space-y-3">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Export</h3>
          {total === 0 ? (
            <p className="text-[12px] text-ink-faint">No projects to share yet.</p>
          ) : (
            <div className="space-y-2.5">
              {groups.map((group) => (
                <fieldset key={group.label}>
                  <legend className="text-[12px] font-medium text-ink-soft">{group.label}</legend>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {group.formats.map((format) => (
                      <label key={format} className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
                        <input type="checkbox" name="format" value={format} className="accent-current" />
                        {PROJECT_FORMAT_LABELS[format]}
                        <span className="text-ink-faint">{counts.get(format)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          <div className="space-y-1 border-t border-line pt-2.5">
            <label
              className="flex items-center gap-1.5 text-[12.5px] text-ink-soft"
              data-tip="Where each project was sent, when, and what came back"
            >
              <input type="checkbox" name="submissions" value="1" defaultChecked />
              Include submission history
            </label>
            <label
              className="flex items-center gap-1.5 text-[12.5px] text-ink-soft"
              data-tip="Your own notes and the replies outlets sent. Leave unticked to keep them private."
            >
              <input type="checkbox" name="notes" value="1" />
              Include private notes and replies
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className={buttonClass}
              disabled={total === 0}
              data-tip="Save only the kinds of work ticked above (nothing ticked saves everything)"
            >
              <Download className="size-3.5" /> Export ticked
            </button>
            <button
              type="submit"
              name="all"
              value="1"
              className={buttonClass}
              disabled={total === 0}
              data-tip={`Save all ${total} projects in one file`}
            >
              <Download className="size-3.5" /> Export everything
            </button>
          </div>
          <p className="text-[11px] text-ink-faint">The file goes to your Downloads folder.</p>
        </form>

        <form action={importShareFileAction} className="space-y-3">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Import</h3>
          <p className="text-[12px] leading-relaxed text-ink-soft">
            Choose a share file someone sent you. New projects are added with the tag{" "}
            <span className="font-mono">shared</span>. A project you already have (same title and
            format) is left as it is and only gains submissions it lacks, so importing twice is safe.
          </p>
          <input
            type="file"
            name="file"
            accept=".json,application/json"
            className="block w-full text-[12px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2.5 file:py-1 file:text-[12px] file:text-ink-soft"
          />
          <button type="submit" className={buttonClass} data-tip="Add the projects in the chosen file">
            <Upload className="size-3.5" /> Import share file
          </button>
          <p className="text-[11px] text-ink-faint">
            You can also drop share files into the Imports folder below and press Import lists.
          </p>
        </form>
      </div>
    </section>
  );
}
