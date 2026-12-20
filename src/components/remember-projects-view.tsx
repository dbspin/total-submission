"use client";

import { useEffect } from "react";

import { PROJECTS_VIEW_COOKIE } from "@/lib/projects-view";

// Keeps the kind-of-work filter and the cards/list choice, so coming back to
// Projects from inside a project shows the same view.
export function RememberProjectsView({ category, view }: { category: string; view: string }) {
  useEffect(() => {
    const value = encodeURIComponent(new URLSearchParams({ category, view }).toString());
    document.cookie = `${PROJECTS_VIEW_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
  }, [category, view]);
  return null;
}
