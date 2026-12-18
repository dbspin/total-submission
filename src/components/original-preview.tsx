"use client";

import { ArrowUpRight, Eye, EyeOff, FileText, Globe, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import type { PagePreview } from "@/server/preview/extract";

type Kind = "job" | "opportunity" | "application" | "event";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; preview: PagePreview }
  | { status: "error"; message: string };

/**
 * "Preview here" for an original advert or scheme page: a reader view of the
 * page's text, plus the live page in a frame where the site allows it.
 */
export function OriginalPreview({
  kind,
  id,
  url,
  openLabel = "Original",
  defaultOpen = false,
  hideControls = false,
  className,
}: {
  kind: Kind;
  id: string;
  url: string;
  openLabel?: string;
  defaultOpen?: boolean;
  /** Hide the Preview/Original buttons; the parent opens and closes it. */
  hideControls?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [view, setView] = useState<"text" | "live">("text");
  const [state, setState] = useState<State>({ status: "idle" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch(`/api/preview/${kind}/${encodeURIComponent(id)}`);
      const body = await response.json();
      if (!response.ok) {
        setState({ status: "error", message: body.error ?? "The page couldn't be read." });
        return;
      }
      setState({ status: "ready", preview: body as PagePreview });
    } catch {
      setState({ status: "error", message: "The app couldn't fetch the page." });
    }
  }, [kind, id]);

  useEffect(() => {
    if (open && state.status === "idle") void load();
  }, [open, state.status, load]);

  const preview = state.status === "ready" ? state.preview : null;
  const thin = preview ? preview.blocks.length <= 1 : false;

  return (
    <div className={cn("space-y-3", className)}>
      {hideControls ? null : (
      <div className="flex flex-wrap items-center gap-2">
        <button
          data-tip={open ? "Close the preview" : "Read the original page here, without leaving the app"}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] font-medium text-ink transition-colors hover:border-line-strong"
        >
          {open ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {open ? "Hide preview" : "Preview here"}
        </button>
        <a
          data-tip="Open the original page in your browser"
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-ink hover:underline"
        >
          {openLabel} <ArrowUpRight className="size-3.5" />
        </a>
      </div>
      )}

      {open ? (
        <div className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-muted px-3 py-1.5">
            <p className="min-w-0 truncate text-[11px] uppercase tracking-[0.12em] text-ink-faint">
              {preview?.siteName ?? hostOf(url)}
            </p>
            <div className="flex shrink-0 items-center gap-1" role="tablist" aria-label="Preview view">
              <ViewTab title="The page's words, laid out plainly" active={view === "text"} onClick={() => setView("text")} icon={<FileText className="size-3" />}>
                Text
              </ViewTab>
              <ViewTab
                active={view === "live"}
                onClick={() => setView("live")}
                icon={<Globe className="size-3" />}
                title={preview && !preview.frameable ? "This site doesn't allow being shown inside other apps" : "The page as it looks on its own site"}
              >
                Live page
              </ViewTab>
            </div>
          </div>

          {view === "live" ? (
            preview && !preview.frameable ? (
              <p className="px-4 py-6 text-[13px] leading-relaxed text-ink-soft">
                This site doesn&rsquo;t allow itself to be shown inside other apps. The Text view
                has what it says, or open the original.
              </p>
            ) : (
              <iframe
                src={url}
                title={`Original page: ${preview?.title ?? url}`}
                className="h-[70vh] w-full bg-white"
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            )
          ) : state.status === "loading" || state.status === "idle" ? (
            <p className="flex items-center gap-2 px-4 py-6 text-[13px] text-ink-soft">
              <Loader2 className="size-3.5 animate-spin" /> Reading the original page…
            </p>
          ) : state.status === "error" ? (
            <div className="space-y-2 px-4 py-5 text-[13px] leading-relaxed text-ink-soft">
              <p>{state.message}</p>
              <button type="button" onClick={() => void load()} className="text-[12.5px] text-accent-ink hover:underline">
                Try again
              </button>
            </div>
          ) : preview ? (
            <article className="max-h-[70vh] space-y-2.5 overflow-y-auto px-4 py-4">
              {preview.title ? (
                <h3 className="font-serif text-lg font-semibold leading-snug text-ink">{preview.title}</h3>
              ) : null}
              {preview.facts.length > 0 ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-y border-line py-2 text-[12px]">
                  {preview.facts.map((fact) => (
                    <div key={fact.label} className="contents">
                      <dt className="text-ink-faint">{fact.label}</dt>
                      <dd className="text-ink-soft">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <PreviewBody preview={preview} />
              {thin ? (
                <p className="rounded-md border border-line bg-surface-muted px-3 py-2 text-[12px] leading-relaxed text-ink-faint">
                  The page only gave a summary
                  {preview.frameable ? " — try the Live page view, or open the original." : ". Open the original for the full text."}
                </p>
              ) : null}
              <p className="pt-1 text-[10.5px] uppercase tracking-wide text-ink-faint">
                Text read from the page · layout and images left out
              </p>
            </article>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PreviewBody({ preview }: { preview: PagePreview }) {
  // Group runs of list items into one <ul>.
  const groups: Array<{ kind: "li"; items: string[] } | { kind: "h" | "p"; text: string }> = [];
  for (const block of preview.blocks) {
    const last = groups[groups.length - 1];
    if (block.type === "li") {
      if (last && last.kind === "li") last.items.push(block.text);
      else groups.push({ kind: "li", items: [block.text] });
    } else {
      groups.push({ kind: block.type, text: block.text });
    }
  }

  return (
    <>
      {groups.map((group, index) =>
        group.kind === "li" ? (
          <ul key={index} className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-ink">
            {group.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        ) : group.kind === "h" ? (
          <h4 key={index} className="pt-1.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-ink">
            {group.text}
          </h4>
        ) : (
          <p key={index} className="text-[13.5px] leading-relaxed text-ink">
            {group.text}
          </p>
        ),
      )}
    </>
  );
}

function ViewTab({
  active,
  onClick,
  icon,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      data-tip={title}
      className={cn(
        "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11.5px] transition-colors",
        active ? "bg-ink text-surface" : "text-ink-soft hover:text-ink",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}
