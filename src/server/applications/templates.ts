import type { DB } from "../db";
import { requirementTemplateItems, requirementTemplates } from "../db/schema";
import type { RequirementKind } from "../db/schema";

/**
 * Requirement templates.
 *
 * A job application and an Arts Council bursary share almost nothing except
 * "you need documents", so the checklist is derived from a template rather than
 * invented per application. Every item is editable afterwards; these are
 * sensible starting points, not gospel.
 */

export type TemplateItemDef = {
  label: string;
  kind: RequirementKind;
  wordLimit?: number;
  charLimit?: number;
  notes?: string;
};

export type TemplateDef = {
  key: string;
  label: string;
  subjectKind: "funding" | "job";
  description: string;
  items: TemplateItemDef[];
};

export const TEMPLATE_DEFS: TemplateDef[] = [
  {
    key: "job-general",
    label: "Job application — general",
    subjectKind: "job",
    description: "The default set for an advert that doesn't specify much.",
    items: [
      { label: "CV / résumé", kind: "document" },
      {
        label: "Cover letter",
        kind: "form_field",
        wordLimit: 400,
        notes: "Tailor the opening to the organisation, not the role title.",
      },
      { label: "Portfolio or showreel link", kind: "reference" },
      { label: "Two references", kind: "reference" },
      { label: "Right-to-work confirmation", kind: "signature" },
      { label: "Completed application form", kind: "document" },
    ],
  },
  {
    key: "job-film-tv",
    label: "Film & TV role",
    subjectKind: "job",
    description: "Development, production, directing and programming roles.",
    items: [
      { label: "CV / résumé", kind: "document" },
      { label: "Cover letter", kind: "form_field", wordLimit: 400 },
      {
        label: "Script or treatment sample",
        kind: "document",
        notes: "Often capped at ten pages — check the advert.",
      },
      { label: "Credits / slate list", kind: "document" },
      { label: "Two references", kind: "reference" },
    ],
  },
  {
    key: "job-lecturing",
    label: "Lecturing post",
    subjectKind: "job",
    description: "University and college teaching applications.",
    items: [
      { label: "CV / résumé", kind: "document" },
      { label: "Cover letter", kind: "form_field", wordLimit: 800 },
      { label: "Teaching statement", kind: "form_field", wordLimit: 500 },
      { label: "Sample syllabus or module outline", kind: "document" },
      { label: "Two academic references", kind: "reference" },
      { label: "Qualification transcripts", kind: "document" },
    ],
  },
  {
    key: "funding-screen-ireland",
    label: "Screen Ireland — development",
    subjectKind: "funding",
    description: "Development funding: repayable loan, tax clearance required.",
    items: [
      { label: "Project description", kind: "form_field", wordLimit: 500 },
      { label: "Writer's statement", kind: "form_field", wordLimit: 300 },
      { label: "Treatment or screenplay extract", kind: "document" },
      { label: "Budget", kind: "document" },
      {
        label: "Tax clearance certificate",
        kind: "document",
        notes: "Applications without one are rejected outright.",
      },
      { label: "Declaration", kind: "signature" },
    ],
  },
  {
    key: "funding-arts-council",
    label: "Arts Council — bursary / project award",
    subjectKind: "funding",
    description: "Bursary and Project Award applications via Online Services.",
    items: [
      { label: "Artistic statement", kind: "form_field", wordLimit: 500 },
      { label: "Development plan", kind: "form_field", wordLimit: 300 },
      { label: "Budget", kind: "document" },
      { label: "Support materials", kind: "document" },
      { label: "Declaration", kind: "signature" },
    ],
  },
];

/** Which template suits a job, based on the category the scorer assigned. */
export function templateForJob(categoryKey: string | null | undefined): string {
  switch (categoryKey) {
    case "teaching":
      return "job-lecturing";
    case "screenwriting":
    case "directing":
    case "development_production":
    case "festival_programming":
      return "job-film-tv";
    default:
      return "job-general";
  }
}

/** Which template suits a funding opportunity, based on who publishes it. */
export function templateForOpportunity(sourceId: string | null | undefined): string {
  if (sourceId === "screen-ireland") return "funding-screen-ireland";
  return "funding-arts-council";
}

/** Idempotent: inserts any template that is missing, and its items with it. */
export function seedTemplates(db: DB): number {
  let inserted = 0;

  for (const def of TEMPLATE_DEFS) {
    const existing = db
      .select({ id: requirementTemplates.id })
      .from(requirementTemplates)
      .all()
      .find((row) => row.id === def.key);

    if (existing) continue;

    db.insert(requirementTemplates)
      .values({
        id: def.key,
        key: def.key,
        label: def.label,
        subjectKind: def.subjectKind,
        description: def.description,
      })
      .run();

    def.items.forEach((item, index) => {
      db.insert(requirementTemplateItems)
        .values({
          id: `${def.key}:${index}`,
          templateId: def.key,
          label: item.label,
          kind: item.kind,
          wordLimit: item.wordLimit ?? null,
          charLimit: item.charLimit ?? null,
          notes: item.notes ?? null,
          position: index,
        })
        .run();
    });

    inserted += 1;
  }

  return inserted;
}
