/** Light or dark appearance. "system" follows the computer, live. Stored as the setting ui.theme. */
export const THEME_KEY = "ui.theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Anything unknown (an older build's value, a typo in a shared file) falls back to "system". */
export function normalizeTheme(value: string | null | undefined): Theme {
  return (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "system";
}

/**
 * Runs in <head> before the page paints, so there is no white flash. It sets
 * data-mode="light"|"dark" from data-theme and the system setting, and updates it
 * when the system flips or the setting changes. Kept as a string for an inline script.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)");function a(){var t=d.getAttribute("data-theme");d.setAttribute("data-mode",t==="dark"||(t!=="light"&&m.matches)?"dark":"light")}a();if(m.addEventListener)m.addEventListener("change",a);else if(m.addListener)m.addListener(a);new MutationObserver(a).observe(d,{attributes:true,attributeFilter:["data-theme"]})})();`;
