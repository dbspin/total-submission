/**
 * Very small language heuristic for job ads.
 *
 * The Arbeitnow API has no language field, and plenty of German ads are written
 * in English with a "(m/w/d)" suffix. Counting German function words and
 * umlaut-bearing tokens is enough to separate the two without a model call.
 */
const GERMAN_WORDS = new Set([
  "der", "die", "das", "und", "oder", "mit", "für", "fur", "wir", "sie", "sie",
  "ist", "sind", "bei", "den", "dem", "des", "ein", "eine", "einen", "einem",
  "auch", "sowie", "im", "zur", "zum", "von", "auf", "als", "werden", "wird",
  "haben", "hat", "nicht", "uns", "unser", "dein", "dich", "bewirb", "bewerben",
  "stelle", "stellenangebot", "aufgaben", "profil", "anforderungen", "kenntnisse",
  "erfahrung", "bereich", "standort", "team", "wir", "ihre", "ihr", "deine",
]);

export function looksEnglish(title: string, body?: string | null): boolean {
  const text = `${title} ${body ?? ""}`.toLowerCase();
  const tokens = text
    .split(/[^\p{L}]+/u)
    .filter((token) => token.length > 1)
    .slice(0, 220);

  if (tokens.length === 0) return true;

  const germanHits = tokens.filter(
    (token) => GERMAN_WORDS.has(token) || /[äöüß]/.test(token),
  ).length;

  return germanHits / tokens.length < 0.05;
}

/**
 * Arts-relevance gate for boards that carry every sector (jobs.ge).
 *
 * Latin terms are matched on word boundaries: plain substring matching made
 * "department" contain "art", which let a pharma marketing job through. Georgian
 * terms are matched by stem, since the language agglutinates.
 */
const ARTS_PATTERNS: RegExp[] = [
  /\bfilms?\b/i,
  /\bcinema\b/i,
  /\bcinematic\b/i,
  /\bdocumentar(y|ies)\b/i,
  /\banimation\b/i,
  /\banimat(or|ion studio)/i,
  /\bscript(s|ed|ing|writer)?\b/i,
  /\bscreenplay\b/i,
  /\bscreenwriter\b/i,
  /\btheat(re|er)\b/i,
  /\bfestival(s)?\b/i,
  /\bcurator\b/i,
  /\bgaller(y|ies)\b/i,
  /\bmuseum(s)?\b/i,
  /\blecturer\b/i,
  /\bprofessor\b/i,
  /\barts?\b/i,
  /\bcultural\b/i,
  /\bvideo editor\b/i,
  /\bfilm editor\b/i,
  /\bcolourist\b/i,
  /\bcolorist\b/i,
  /\bcinematograph(y|er)\b/i,
  /\bcamera operator\b/i,
  /\bsound designer\b/i,
  /\bcomposer\b/i,
  /\bphotograph(y|er)\b/i,
  /\bcreative director\b/i,
  /\bartistic director\b/i,
  /\bproduction coordinator\b/i,
  /\bfilm producer\b/i,
  /\btheatre producer\b/i,
  /\bmusic producer\b/i,
  /\b(dance|music|art|drama|film|theatre|theater)\s+(teacher|tutor)\b/i,
  /\bacting\s+(teacher|coach)\b/i,
];

const ARTS_GEORGIAN = [
  "კინო",
  "ფილმ",
  "სცენარ",
  "რეჟისორ",
  "თეატრ",
  "კურატორ",
  "ფესტივალ",
  "ხელოვნ",
  "კულტურ",
  "ლექტორ",
  "მასწავლებ",
  "ოპერატორ",
  "მონტაჟ",
  "კომპოზიტორ",
  "ფოტოგრაფ",
  "გალერე",
  "მუზეუმ",
];

export function looksArtsRelated(title: string, body?: string | null): boolean {
  const text = `${title} ${body ?? ""}`;
  if (ARTS_PATTERNS.some((pattern) => pattern.test(text))) return true;
  const lower = text.toLowerCase();
  return ARTS_GEORGIAN.some((stem) => lower.includes(stem));
}

