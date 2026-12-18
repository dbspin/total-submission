import type { Metadata, Viewport } from "next";

import { AppShell } from "@/components/app-shell";
import { DisclaimerNotice } from "@/components/disclaimer-notice";
import { DISCLAIMER_SETTING } from "@/lib/disclaimer";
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
    themeColor: currentLook() === "loud" ? "#ff5a1f" : "#e4e4e0",
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const look = currentLook();
  const showDisclaimer = !getSetting(DISCLAIMER_SETTING, "");

  return (
    <html lang="en" data-look={look}>
      <body>
        <AppShell look={look}>{children}</AppShell>
        <DisclaimerNotice show={showDisclaimer} />
      </body>
    </html>
  );
}
