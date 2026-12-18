/**
 * "Report a problem" opens a new GitHub issue in the browser with a short
 * template filled in. Only the app version, build and macOS version go in:
 * no paths, project names, settings or anything else about the person.
 * Nothing is sent by the app; the person edits the text and submits it on
 * GitHub themselves.
 */
export const ISSUES_REPO = "dbspin/total-submission";

export type AppFacts = { version: string; build: string; macos: string };

export function reportProblemUrl(facts?: AppFacts): string {
  const base = `https://github.com/${ISSUES_REPO}/issues/new`;
  if (!facts) return base;
  const body = [
    "**What happened?**",
    "",
    "",
    "**What did you expect?**",
    "",
    "",
    "**Steps to reproduce**",
    "1. ",
    "",
    "**About this copy** (added automatically; no personal data)",
    `- App: ${facts.version} (build ${facts.build})`,
    `- macOS: ${facts.macos}`,
  ].join("\n");
  const query = new URLSearchParams({ labels: "bug", body });
  return `${base}?${query.toString()}`;
}
