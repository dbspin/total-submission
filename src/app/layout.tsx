import type { Metadata, Viewport } from "next";

import { AppShell } from "@/components/app-shell";
import { DisclaimerNotice } from "@/components/disclaimer-notice";
import { DISCLAIMER_SETTING } from "@/lib/disclaimer";
import { THEME_KEY, THEME_SCRIPT, normalizeTheme } from "@/lib/theme";
import { getSetting } from "@/server/settings";
import "./globals.css";

export const metadata: Metadata = {
  title: "Total Submission",
  description:
    "Research funding, track projects and prepare submissions — built for Irish writers and directors.",
};

function currentLook(): "field" | "loud" {
  return getSetting("ui.look", "loud") === "field" ? "field" : "loud";
}

export function generateViewport(): Viewport {
  return {
    width: "device-width",
    initialScale: 1,
    // Light and dark browser chrome; the loud look keeps its orange bar in both.
    themeColor:
      currentLook() === "loud"
        ? "#ff5a1f"
        : [
            { media: "(prefers-color-scheme: light)", color: "#e4e4e0" },
            { media: "(prefers-color-scheme: dark)", color: "#181817" },
          ],
    colorScheme: "light dark",
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const look = currentLook();
  const theme = normalizeTheme(getSetting(THEME_KEY, "system"));
  const showDisclaimer = !getSetting(DISCLAIMER_SETTING, "");

  return (
    <html lang="en" data-look={look} data-theme={theme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <AppShell look={look}>{children}</AppShell>
        <DisclaimerNotice show={showDisclaimer} />
      </body>
    </html>
  );
}
