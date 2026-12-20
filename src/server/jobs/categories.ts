/**
 * Job categories the user can toggle in Settings.
 *
 * Keywords are per-language because boards publish in their own language: a
 * Georgian advert for a director says რეჟისორი, not "director". Matching is
 * literal substring work on the title, so these lists are the whole matcher.
 */

export type JobVocab = {
  en: string[];
  de?: string[];
  ka?: string[];
};

export type JobCategory = {
  id: string;
  label: string;
  /** Shown under the toggle in settings. */
  description: string;
  enabled: boolean;
  terms: JobVocab;
};

export const DEFAULT_JOB_CATEGORIES: JobCategory[] = [
  {
    id: "screenwriting",
    label: "Screenwriting & script development",
    description: "Screenplays, script editing, story departments, development notes.",
    enabled: true,
    terms: {
      en: [
        "screenwriter",
        "screenplay",
        "script editor",
        "script development",
        "script consultant",
        "story editor",
        "head writer",
        "staff writer",
      ],
      de: ["drehbuch", "autor", "autorin", "stoffentwicklung"],
      ka: ["სცენარი", "სცენარისტი", "დრამატურგი"],
    },
  },
  {
    id: "directing",
    label: "Directing",
    description: "Directing roles, shadowing schemes, assistant directing.",
    enabled: true,
    terms: {
      en: [
        "director of photography",
        "film director",
        "theatre director",
        "artistic director",
        "stage director",
        "assistant director",
        "shadow director",
        "directing",
      ],
      de: ["regie", "regisseur", "regisseurin"],
      ka: ["რეჟისორი", "რეჟისურა"],
    },
  },
  {
    id: "development_production",
    label: "Development & production office",
    description: "Development executives, producers, coordinators, line producers.",
    enabled: true,
    terms: {
      en: ["development executive", "development producer", "producer", "production coordinator", "production manager", "line producer"],
      de: ["produzent", "produktion", "herstellungsleitung"],
      ka: ["პროდიუსერი", "წარმოება"],
    },
  },
  {
    id: "festival_programming",
    label: "Festival, programming & curation",
    description: "Programmers, curators, festival coordination and cultural programming.",
    enabled: true,
    terms: {
      en: [
        "festival programmer",
        "head of programme",
        "programme manager",
        "festival coordinator",
        "festival manager",
        "programmer",
        "curator",
      ],
      de: ["kurator", "festivalleitung", "programmleitung"],
      ka: ["კურატორი", "ფესტივალი", "პროგრამა"],
    },
  },
  {
    id: "teaching",
    label: "Teaching & lecturing",
    description: "Lectureships, tutoring, teaching fellowships in film and writing.",
    enabled: true,
    terms: {
      en: ["lecturer", "tutor", "teaching fellow", "associate lecturer", "visiting lecturer", "professor"],
      de: ["dozent", "lehrbeauftragte", "professur", "lektor"],
      ka: ["ლექტორი", "მასწავლებელი", "პროფესორი"],
    },
  },
  {
    id: "camera",
    label: "Camera & lighting",
    description: "Cinematographers, camera operators, focus pullers, gaffers.",
    enabled: true,
    terms: {
      en: [
        "director of photography",
        "cinematographer",
        "camera operator",
        "camera assistant",
        "focus puller",
        "steadicam",
        "gaffer",
        "dop",
        "videographer",
        "videography",
        "video production",
        "video producer",
        "video journalist",
      ],
      de: [
        "kameramann",
        "kamerafrau",
        "bildgestaltung",
        "oberbeleuchter",
        "videograf",
        "videoproduktion",
      ],
      ka: ["ოპერატორი", "კამერა"],
    },
  },
  {
    id: "post_production",
    label: "Film / video editor & colourist",
    description: "Editors, colourists, conform and post-production roles.",
    enabled: true,
    terms: {
      en: [
        "colourist",
        "colorist",
        "colour grader",
        "online editor",
        "assistant editor",
        "conform",
        "post-production",
        "post production",
        "visual effects",
        "vfx",
        "editor",
      ],
      de: ["cutter", "schnitt", "farbkorrektur", "postproduktion"],
      ka: ["მონტაჟი", "რედაქტორი"],
    },
  },
  {
    id: "sound",
    label: "Sound & music",
    description: "Sound designers, recordists, mixers and composers.",
    enabled: true,
    terms: {
      en: [
        "sound designer",
        "sound recordist",
        "boom operator",
        "re-recording mixer",
        "sound editor",
        "composer",
      ],
      de: ["tonmeister", "tonassistent", "komponist"],
      ka: ["ხმა", "კომპოზიტორი"],
    },
  },
  {
    id: "arts_admin",
    label: "Arts administration",
    description: "Arts officers, programme managers, project administration.",
    enabled: false,
    terms: {
      en: [
        "arts officer",
        "arts administrator",
        "programme manager",
        "project manager",
        "administrator",
      ],
      de: ["kulturmanagement", "kulturmanager", "verwaltung"],
      ka: ["ადმინისტრატორი", "მენეჯერი"],
    },
  },
];

/**
 * Parses user overrides out of settings.
 *
 * The stored JSON is *only* overrides — `{id, enabled?, terms?}` — never a full
 * copy of the defaults. That way improving the built-in vocabulary ships to
 * existing installs instead of being frozen behind an old settings row.
 */
export function parseOverrides(json: string | null | undefined): CategoryOverride[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as CategoryOverride[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type CategoryOverride = {
  id: string;
  enabled?: boolean;
  terms?: Partial<JobVocab>;
};

/** Defaults with the user's overrides applied, in the original order. */
export function resolveCategories(json: string | null | undefined): JobCategory[] {
  const overrides = new Map(parseOverrides(json).map((entry) => [entry.id, entry]));

  return DEFAULT_JOB_CATEGORIES.map((category) => {
    const override = overrides.get(category.id);
    if (!override) return category;
    return {
      ...category,
      enabled: override.enabled ?? category.enabled,
      terms: {
        en: override.terms?.en ?? category.terms.en,
        de: override.terms?.de ?? category.terms.de,
        ka: override.terms?.ka ?? category.terms.ka,
      },
    };
  });
}

/** Reads the categories out of settings, falling back to the defaults. */
export function parseCategories(json: string | null | undefined): JobCategory[] {
  return resolveCategories(json);
}

/** Flattens the enabled (or switched-off) categories into one lookup of term → category id. */
export function buildTermIndex(
  categories: JobCategory[],
  { enabled = true }: { enabled?: boolean } = {},
): Array<{ term: string; categoryId: string; label: string }> {
  const index: Array<{ term: string; categoryId: string; label: string }> = [];
  for (const category of categories) {
    if (category.enabled !== enabled) continue;
    for (const terms of Object.values(category.terms)) {
      for (const term of terms ?? []) {
        index.push({ term: term.toLowerCase(), categoryId: category.id, label: category.label });
      }
    }
  }
  // Longest first: "script editor" must win over "editor".
  return index.sort((a, b) => b.term.length - a.term.length);
}
