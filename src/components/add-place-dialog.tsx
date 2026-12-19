"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { PLACE_LINK_KINDS, PLACE_LINK_LABELS, type PlaceLinkKind } from "@/lib/places";
import { addPlaceAction, addStarterPackAction } from "@/server/places/actions";

const inputClass =
  "h-8 w-full rounded-md border border-line bg-surface px-2 text-[13px] text-ink placeholder:text-ink-faint";
const buttonClass =
  "flex h-8 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink";

/**
 * A quiet "+ place" chip for the end of a tab's filter row. It opens a small
 * dialog that reuses the My places actions: add a place with one link (the
 * link type is preselected for this tab), add a starter pack, or jump to
 * Settings to manage everything.
 */
export function AddPlaceDialog({
  tab,
  kind,
  packs,
  countries,
  notice,
}: {
  tab: "/research" | "/jobs" | "/events";
  kind: PlaceLinkKind;
  packs: { id: string; title: string }[];
  /** Labels are worked out on the server so they match what the browser draws. */
  countries: { code: string; label: string }[];
  notice?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        data-tip="Add a city or country of your own, or a ready-made starter pack"
        className="flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-0.5 font-mono text-[12px] lowercase text-ink-faint transition-colors hover:border-ink hover:text-ink"
      >
        <Plus className="size-3" /> place
      </button>
      {notice ? <span className="text-[12px] text-ink-soft">{notice}</span> : null}
      <dialog
        ref={dialog}
        aria-labelledby={`add-place-${tab}`}
        className="m-auto w-[min(92vw,24rem)] rounded-lg border border-line-strong bg-surface p-5 text-ink shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={`add-place-${tab}`} className="font-serif text-lg font-semibold">
            Add a place
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close"
            className="rounded-md p-1 text-ink-faint hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
          A city or region gets its own key here, with the links you give it.
        </p>

        <form action={addPlaceAction} className="mt-3 grid gap-1.5">
          <input type="hidden" name="return_to" value={tab} />
          <input name="name" className={inputClass} placeholder="City or region, e.g. Lisbon" aria-label="Place name" required />
          <select name="country" className={inputClass} aria-label="Country" defaultValue="" required>
            <option value="" disabled>
              Country…
            </option>
            {countries.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-[7rem_1fr] gap-1.5">
            <select name="kind" className={inputClass} aria-label="What the link is for" defaultValue={kind}>
              {PLACE_LINK_KINDS.map((entry) => (
                <option key={entry} value={entry}>
                  {PLACE_LINK_LABELS[entry]}
                </option>
              ))}
            </select>
            <input name="url" type="url" className={inputClass} placeholder="Page address (https://…)" aria-label="Page address" />
          </div>
          <input
            name="feedUrl"
            type="url"
            className={inputClass}
            placeholder="Feed address, if the site has one (optional)"
            aria-label="Feed address"
          />
          <button type="submit" className={buttonClass}>
            <Plus className="size-3.5" /> Add place
          </button>
        </form>

        {packs.length > 0 ? (
          <form action={addStarterPackAction} className="mt-4 grid gap-1.5 border-t border-line pt-3">
            <input type="hidden" name="return_to" value={tab} />
            <label className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">Or a starter pack</label>
            <select name="pack" className={inputClass} aria-label="Starter pack" defaultValue="" required>
              <option value="" disabled>
                Choose a pack…
              </option>
              {packs.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.title}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonClass}>
              <Plus className="size-3.5" /> Add starter pack
            </button>
          </form>
        ) : null}

        <p className="mt-4 text-[12px] text-ink-faint">
          <Link href="/settings#places" className="underline underline-offset-2 hover:text-ink">
            Manage all places in Settings
          </Link>
        </p>
      </dialog>
    </>
  );
}
