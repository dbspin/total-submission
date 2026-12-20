import { cn } from "@/lib/utils";

/* The pieces every Settings card is built from, so they look like the rest of the app. */

export const inputClass =
  "block w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:outline-none";
export const labelClass = "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";
export const buttonClass =
  "flex h-8 w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-ink hover:text-ink disabled:opacity-50";
export const primaryButtonClass =
  "rounded-md bg-accent px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong";

export function SettingsCard({
  title,
  blurb,
  section,
  id,
  wide,
  actions,
  children,
}: {
  title: string;
  blurb?: React.ReactNode;
  /** Which tab's colour lights the card. */
  section?: string;
  id?: string;
  wide?: boolean;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section id={id} data-section={section} className={cn("card scroll-mt-24 p-5", wide && "lg:col-span-2")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif font-semibold text-ink">{title}</h2>
          {blurb ? <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-soft">{blurb}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** A tick box or radio button drawn as a key with a light on it. */
export function Choice({
  type = "checkbox",
  name,
  value,
  checked,
  tip,
  className,
  children,
}: {
  type?: "checkbox" | "radio";
  name: string;
  value?: string;
  checked: boolean;
  tip?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("choice", className)} data-tip={tip}>
      <input type={type} name={name} value={value} defaultChecked={checked} data-server={String(checked)} />
      <span>{children}</span>
    </label>
  );
}

/** A titled set of choices. */
export function ChoiceGroup({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className={labelClass}>{legend}</legend>
      <div className="mt-2 flex flex-wrap items-start gap-2">{children}</div>
    </fieldset>
  );
}
