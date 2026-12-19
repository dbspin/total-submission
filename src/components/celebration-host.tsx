"use client";

import { useEffect, useRef } from "react";

import { celebrate } from "@/lib/celebrate";

/**
 * Listens for the person's own "mark as submitted": a status form whose select is being
 * changed TO "submitted". It never looks at page loads, sync, imports or server data, so
 * nothing but a click on that form can trigger it. Mounted once in the app shell.
 */
export function CelebrationHost({ sound, animation }: { sound: boolean; animation: boolean }) {
  const settings = useRef({ sound, animation });
  settings.current = { sound, animation };

  useEffect(() => {
    function onSubmit(event: SubmitEvent) {
      if (!event.isTrusted) return; // only a real click or key press
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const select = form.querySelector<HTMLSelectElement>('select[name="status"]');
      if (!select || select.value !== "submitted") return;
      const before = Array.from(select.options).find((option) => option.defaultSelected)?.value;
      if (before === "submitted") return; // already submitted: nothing new to celebrate
      if (!settings.current.sound && !settings.current.animation) return;
      celebrate(settings.current);
    }
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, []);

  return null;
}
