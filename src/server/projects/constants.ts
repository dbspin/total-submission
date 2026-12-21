/**
 * Canonical project vocabularies.
 *
 * They live here rather than inside `actions.ts` because server-action modules
 * cannot be imported by scripts. `schema.ts` owns the types; this file owns the
 * runtime lists, so validation and forms cannot drift apart.
 */
export const PROJECT_FORMATS = [
  "feature",
  "short",
  "documentary",
  "tv_drama",
  "tv_unscripted",
  "animation",
  "tv_series",
  "web_series",
  "comedy",
  "novel",
  "short_stories",
  "poetry_collection",
  "nonfiction_book",
  "play",
  "screenplay",
  "radio",
  "poem",
  "experimental",
  "painting",
  "drawing_print",
  "sculpture",
  "photography",
  "installation",
  "moving_image",
  "mixed_media",
  "other",
] as const;

export const PROJECT_STAGES = [
  "idea",
  "development",
  "drafting",
  "draft_complete",
  "revisions",
  "financing",
  "production",
  "post",
  "final_delivery",
  // Shown as "Ready to Submit". Stored as "dormant" so older copies, sync and shared files still read it.
  "dormant",
  "submitted",
  "published",
] as const;

export type ProjectFormatValue = (typeof PROJECT_FORMATS)[number];
export type ProjectStageValue = (typeof PROJECT_STAGES)[number];

/** What each status is called on screen, in menu order. */
export const PROJECT_STAGE_LABELS: Record<ProjectStageValue, string> = {
  idea: "Idea",
  development: "Development",
  drafting: "Drafting",
  draft_complete: "Draft complete",
  revisions: "Revisions",
  financing: "Financing",
  production: "Production",
  post: "Post",
  final_delivery: "Final delivery",
  dormant: "Ready to Submit",
  submitted: "Out on submission",
  published: "Published",
};

/** What each format is called on screen. */
export const PROJECT_FORMAT_LABELS: Record<ProjectFormatValue, string> = {
  feature: "Feature film",
  short: "Short film",
  documentary: "Documentary",
  tv_drama: "TV drama",
  tv_unscripted: "TV unscripted",
  animation: "Animation",
  tv_series: "TV series",
  web_series: "Web series",
  comedy: "Comedy",
  screenplay: "Screenplay",
  novel: "Novel",
  short_stories: "Short stories",
  poetry_collection: "Poetry collection",
  nonfiction_book: "Non-fiction book",
  play: "Play",
  radio: "Radio / audio",
  poem: "Poem",
  experimental: "Experimental",
  painting: "Painting",
  drawing_print: "Drawing / print",
  sculpture: "Sculpture",
  photography: "Photography",
  installation: "Installation",
  moving_image: "Artists' moving image",
  mixed_media: "Mixed media",
  other: "Other",
};

/** Formats gathered the way people talk about them: screen, writing, stage, audio and fine art. */
export const PROJECT_FORMAT_GROUPS: Array<{ label: string; formats: ProjectFormatValue[] }> = [
  {
    label: "Screen",
    formats: [
      "feature",
      "short",
      "documentary",
      "animation",
      "tv_series",
      "tv_drama",
      "tv_unscripted",
      "web_series",
      "comedy",
      "screenplay",
    ],
  },
  { label: "Stories and writing", formats: ["novel", "short_stories", "nonfiction_book", "poetry_collection", "poem"] },
  { label: "Stage", formats: ["play"] },
  { label: "Audio", formats: ["radio"] },
  {
    label: "Fine art",
    formats: ["painting", "drawing_print", "sculpture", "photography", "installation", "moving_image", "mixed_media"],
  },
  { label: "Other", formats: ["experimental", "other"] },
];

/** The short toggle on the Projects page: one key per group above. */
export const PROJECT_CATEGORIES = [
  { key: "screen", label: "Screen", group: "Screen" },
  { key: "writing", label: "Writing", group: "Stories and writing" },
  { key: "stage", label: "Stage", group: "Stage" },
  { key: "audio", label: "Audio", group: "Audio" },
  { key: "art", label: "Fine art", group: "Fine art" },
  { key: "other", label: "Other", group: "Other" },
] as const;

export type ProjectCategoryKey = (typeof PROJECT_CATEGORIES)[number]["key"];

/** "film" was the key before Screen replaced it; saved views and old links still carry it. */
export function normalizeCategoryKey(key: string | null | undefined): string | null {
  if (key === "film") return "screen";
  return key ?? null;
}

/** The formats listed under one toggle, in menu order: the second row of the Projects filter. */
export function formatsInCategory(key: string): ProjectFormatValue[] {
  const category = PROJECT_CATEGORIES.find((c) => c.key === key);
  return PROJECT_FORMAT_GROUPS.find((g) => g.label === category?.group)?.formats ?? [];
}

/** Which toggle a format sits under. */
export function categoryOfFormat(format: string): ProjectCategoryKey {
  const group = PROJECT_FORMAT_GROUPS.find((g) => (g.formats as string[]).includes(format));
  return PROJECT_CATEGORIES.find((c) => c.group === group?.label)?.key ?? "other";
}

/** Stories, books and poems have no budget to aim for. */
export const hasBudgetTarget = (format: string) => categoryOfFormat(format) !== "writing";

/** A title with no letters ("2270") is only a number from an import, not a name. */
export const isBareNumberTitle = (title: string) => !/\p{L}/u.test(title);
