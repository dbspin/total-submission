import { desc, isNull, sql } from "drizzle-orm";
import { BellOff } from "lucide-react";

import { markAllReadAction } from "@/server/actions";
import { getDb } from "@/server/db";
import { notifications } from "@/server/db/schema";
import { formatDate } from "@/server/format";

export const dynamic = "force-dynamic";

export default function NotificationsPage() {
  const db = getDb();
  const rows = db
    .select()
    .from(notifications)
    .orderBy(desc(notifications.createdAt))
    .limit(100)
    .all();
  const unread = db
    .select({ value: sql<number>`count(*)` })
    .from(notifications)
    .where(isNull(notifications.readAt))
    .get();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="inbox">Notifications</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight text-ink">Notifications</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {unread?.value
              ? `${unread.value} unread.`
              : "Deadlines, new opportunities and document-sync conflicts arrive here."}
          </p>
        </div>
        {unread?.value ? (
          <form action={markAllReadAction}>
            <button
              type="submit"
              className="rounded-md border border-line bg-surface px-3 py-1.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              Mark all read
            </button>
          </form>
        ) : null}
      </header>

      {rows.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <div className="grid size-11 place-items-center rounded-full bg-paper-deep text-ink-faint">
            <BellOff className="size-5" />
          </div>
          <h2 className="mt-4 font-serif text-lg text-ink">Nothing to report</h2>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-ink-soft">
            Once the nightly check runs, anything closing within 30, 14, 7, 3 or 1 days will appear
            here — and as a macOS notification if you leave that switched on.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {rows.map((row) => (
            <li key={row.id} className="flex gap-3 px-4 py-3 transition-colors hover:bg-surface-muted">
              <span
                aria-hidden
                className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
                  row.readAt ? "bg-line-strong" : "bg-accent"
                }`}
              />
              {row.url ? (
                <a
                  href={row.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="min-w-0 flex-1"
                >
                  <span className="block text-sm font-medium text-ink hover:underline">
                    {row.title}
                  </span>
                  {row.body ? (
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-soft">
                      {row.body}
                    </span>
                  ) : null}
                </a>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{row.title}</p>
                  {row.body ? (
                    <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{row.body}</p>
                  ) : null}
                </div>
              )}
              <time className="shrink-0 text-[11px] text-ink-faint">
                {formatDate(row.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
