"use client";

import { KeyRound } from "lucide-react";
import { useFormStatus } from "react-dom";

import { joinByCodeAction } from "@/server/actions";
import { inputClass, primaryButtonClass } from "@/components/settings-ui";
import { cn } from "@/lib/utils";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-tip="Looks for the other person's app and joins. Their app has to be open and online"
      className={primaryButtonClass}
    >
      {pending ? "Connecting…" : "Join"}
    </button>
  );
}

/** Someone sent you a share code (TS-…): paste it and join. */
export function JoinByCodeForm({ back, compact = false }: { back: "/projects" | "/settings"; compact?: boolean }) {
  const form = (
    <form action={joinByCodeAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="back" value={back} />
      <input
        name="code"
        type="text"
        required
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="characters"
        aria-label="Share code"
        placeholder="TS-XXXX-XXXX-XXXX-XXXX-XXXX"
        className={cn(inputClass, "max-w-xs flex-1 font-mono text-[12px] uppercase")}
      />
      <Submit />
    </form>
  );
  if (!compact) return form;
  return (
    <details className="text-[12px] text-ink-faint">
      <summary className="inline-flex cursor-pointer items-center gap-1.5">
        <KeyRound className="size-3.5" /> Have a share code?
      </summary>
      <div className="mt-2">{form}</div>
      <p className="mt-1.5 text-[11px]">It can take up to 40 seconds to find them. Their app must be open.</p>
    </details>
  );
}

