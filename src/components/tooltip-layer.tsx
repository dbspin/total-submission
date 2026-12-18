"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One tooltip for the whole app.
 *
 * Any element with `data-tip="…"` gets a small label printed under it (or
 * above it, near the bottom of the window) when the pointer rests on it or it
 * takes keyboard focus. Elements that still carry a plain `title` are picked
 * up too: the title moves into `data-tip` on first hover, so the slow grey
 * browser tooltip never shows alongside this one.
 *
 * It is a single fixed element, so tooltips are never clipped by a card's
 * overflow and server components only need the attribute, not a wrapper.
 */
type Tip = { text: string; x: number; y: number; above: boolean };

const SHOW_DELAY_MS = 350;
const GAP = 8;

function findTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>("[data-tip], [title]");
  if (!el || el.closest("svg, iframe")) return null;
  if (!el.dataset.tip && el.matches("iframe, abbr, input, textarea, select")) return null;
  if (el.hasAttribute("title")) {
    const title = el.getAttribute("title")?.trim();
    el.removeAttribute("title");
    if (title && !el.dataset.tip) el.dataset.tip = title;
  }
  return el.dataset.tip ? el : null;
}

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const current = useRef<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const place = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (!text) return;
      const rect = el.getBoundingClientRect();
      const above = rect.bottom + 60 > window.innerHeight;
      setTip({
        text,
        x: rect.left + rect.width / 2,
        y: above ? rect.top - GAP : rect.bottom + GAP,
        above,
      });
      el.setAttribute("aria-describedby", "app-tooltip");
    };

    const hide = () => {
      window.clearTimeout(timer.current);
      current.current?.removeAttribute("aria-describedby");
      current.current = null;
      setTip(null);
    };

    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const el = findTarget(event.target);
      if (el === current.current) return;
      hide();
      if (!el) return;
      current.current = el;
      timer.current = window.setTimeout(() => place(el), SHOW_DELAY_MS);
    };

    const onFocus = (event: FocusEvent) => {
      const el = findTarget(event.target);
      // Text fields keep their own placeholder; a label over them while typing only gets in the way.
      if (!el || !el.matches(":focus-visible") || el.matches("input, textarea, select")) return;
      hide();
      current.current = el;
      place(el);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      window.clearTimeout(timer.current);
    };
  }, []);

  // Keep the label inside the window: clamp its centre to 140px from each edge.
  const left = tip ? Math.min(Math.max(tip.x, 140), (typeof window === "undefined" ? 0 : window.innerWidth) - 140) : 0;

  return (
    <div
      id="app-tooltip"
      role="tooltip"
      className="app-tooltip"
      data-open={tip ? "" : undefined}
      data-above={tip?.above ? "" : undefined}
      style={tip ? { left, top: tip.y } : undefined}
    >
      {tip?.text}
    </div>
  );
}
