import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, SettingsCard } from "@/components/settings-ui";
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
    <SettingsCard
      title="Appearance"
      section="appearance"
      blurb="Light or dark, for both the calm and the loud look (that switch stays in the header). By default the app matches your computer and changes when it does."
    >
      <AutoSaveForm action={setThemeAction} className="mt-4">
        <ChoiceGroup legend="Light or dark">
          {THEMES.map((theme) => (
            <Choice
              key={theme}
              type="radio"
              name="theme"
              value={theme}
              checked={current === theme}
              tip={OPTIONS[theme].hint}
            >
              {OPTIONS[theme].label}
            </Choice>
          ))}
        </ChoiceGroup>
      </AutoSaveForm>
    </SettingsCard>
  );
}
