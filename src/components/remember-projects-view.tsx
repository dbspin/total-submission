"use client";

import { useEffect } from "react";

import { PROJECTS_VIEW_COOKIE } from "@/lib/projects-view";

// Keeps the kind-of-work filter, its type, the status button and Cards/List, so
// coming back to Projects from inside a project shows the same view. A session
// cookie: a fresh launch of the app starts on All.
export function RememberProjectsView({
  category,
  format = "",
  stage = "",
  view,
}: {
  category: string;
  format?: string;
  stage?: string;
  view: string;
}) {
  useEffect(() => {
    const saved = new URLSearchParams({ category, ...(format ? { format } : {}), ...(stage ? { stage } : {}), view });
    document.cookie = `${PROJECTS_VIEW_COOKIE}=${encodeURIComponent(saved.toString())}; path=/; samesite=lax`;
  }, [category, format, stage, view]);
  return null;
}
