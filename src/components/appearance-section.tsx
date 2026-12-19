import { cn } from "@/lib/utils";
import { THEMES, THEME_KEY, normalizeTheme, type Theme } from "@/lib/theme";
import { setThemeAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

const OPTIONS: Record<Theme, { label: string; hint: string }> = {
  system: { label: "Match system", hint: "Dark when this computer is dark, light when it is light. Follows it live." },
  light: { label: "Light", hint: "Always light." },
  dark: { label: "Dark", hint: "Always dark." },
};

/** Settings → Appearance: light or dark, for both the calm and the loud look. */
export function AppearanceSection() {
  const current = normalizeTheme(getSetting(THEME_KEY, "system"));

  return (
    <section className="card p-5" data-section="appearance">
      <h2 className="font-serif text-sm font-semibold text-ink">Appearance</h2>
      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
        Light or dark, for both the calm and the loud look (that switch stays in the header). By default
        the app matches your computer and changes when it does.
      </p>
      <form action={setThemeAction} className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Appearance">
        {THEMES.map((theme) => (
          <button
            key={theme}
            type="submit"
            name="theme"
            value={theme}
            role="radio"
            aria-checked={current === theme}
            data-tip={OPTIONS[theme].hint}
            className={cn(
              "rounded-md border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              current === theme
                ? "border-ink bg-ink text-paper"
                : "border-line bg-surface text-ink-soft hover:border-ink hover:text-ink",
            )}
          >
            {OPTIONS[theme].label}
          </button>
        ))}
      </form>
    </section>
  );
}
