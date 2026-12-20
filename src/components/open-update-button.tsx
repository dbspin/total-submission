"use client";

import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { buttonClass } from "@/components/settings-ui";

/** Picks an update file someone sent and takes it in, then goes to the project or application it belongs to. */
export function OpenUpdateButton({ label = "Open an update file", className }: { label?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function take(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/share/update", {
        method: "POST",
        headers: { "x-total-submission": "update", "content-type": "application/octet-stream" },
        body: file,
      });
      const result = (await response.json()) as { ok: boolean; message: string; href?: string };
      setMessage(result.message);
      if (result.ok && result.href) router.push(`${result.href.split("#")[0]}?shared=${encodeURIComponent(result.message.slice(0, 300))}#shared`);
      else router.refresh();
    } catch {
      setMessage("Couldn't open that file.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <span className={className}>
      <input
        ref={input}
        type="file"
        accept=".tsshare"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void take(file);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        data-tip="Take in an update file someone sent you, from Messages, Mail or AirDrop"
        className={buttonClass}
      >
        <FileUp className="mr-1.5 inline size-3.5" />
        {busy ? "Opening…" : label}
      </button>
      {message ? <span className="ml-2 text-[12px] text-ink-soft">{message}</span> : null}
    </span>
  );
}
