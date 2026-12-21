"use client";

import { FolderOpen } from "lucide-react";
import { useSyncExternalStore } from "react";

import { buttonClass } from "@/components/settings-ui";

type NativeBridge = { postMessage: (message: unknown) => Promise<unknown> };

function bridge(): NativeBridge | null {
  const handlers = (window as unknown as { webkit?: { messageHandlers?: Record<string, NativeBridge> } }).webkit
    ?.messageHandlers;
  return handlers?.tsNative ?? null;
}

const subscribe = () => () => {};

/**
 * "Choose…" beside a folder box. Only the Mac app can show the system folder picker, so in a
 * browser the button isn't drawn and the typed path is the way. A folder chosen in the picker is
 * one macOS lets the app use, which a typed path into iCloud Drive may not be.
 */
export function ChooseFolderButton({ inputId, message }: { inputId: string; message: string }) {
  const available = useSyncExternalStore(subscribe, () => bridge() !== null, () => false);
  if (!available) return null;

  async function choose() {
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    if (!input) return;
    const picked = await bridge()?.postMessage({ action: "chooseFolder", start: input.value, message });
    if (typeof picked !== "string" || !picked) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, picked);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return (
    <button
      type="button"
      data-tip="Pick or create the folder in a macOS window. This is the reliable way into iCloud Drive"
      onClick={() => void choose()}
      className={buttonClass}
    >
      <FolderOpen className="size-3.5" /> Choose…
    </button>
  );
}
