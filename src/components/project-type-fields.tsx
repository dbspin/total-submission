"use client";

import { useState } from "react";

import {
  PROJECT_FORMAT_GROUPS,
  PROJECT_FORMAT_LABELS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  hasBudgetTarget,
} from "@/server/projects/constants";
import { cn } from "@/lib/utils";

const FORMATS = PROJECT_FORMAT_GROUPS.flatMap((group) => group.formats);

/**
 * Format, stage and budget target on a project. The budget box follows the
 * format as soon as it is picked: writing has none. A hidden box sends nothing,
 * so an amount already saved is kept.
 */
export function ProjectTypeFields({
  format,
  stage,
  budget,
  fieldClass,
}: {
  format: string;
  stage: string;
  budget: number | null;
  fieldClass: string;
}) {
  const [chosen, setChosen] = useState(format);
  const showBudget = hasBudgetTarget(chosen);

  return (
    // WebKit ignores a height on a select but stretches it to its row, so the row has one even
    // when there is no budget box to set it.
    <div className={cn("grid auto-rows-[minmax(36px,auto)] gap-2", showBudget ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      <select
        name="format"
        aria-label="Format"
        defaultValue={format}
        onChange={(event) => setChosen(event.target.value)}
        className={fieldClass}
      >
        {FORMATS.map((value) => (
          <option key={value} value={value}>
            {PROJECT_FORMAT_LABELS[value]}
          </option>
        ))}
      </select>
      <select name="stage" aria-label="Status" defaultValue={stage} className={fieldClass}>
        {PROJECT_STAGES.map((value) => (
          <option key={value} value={value}>
            {PROJECT_STAGE_LABELS[value]}
          </option>
        ))}
      </select>
      {showBudget ? (
        <input
          name="budget"
          type="number"
          min="0"
          step="500"
          defaultValue={budget ?? ""}
          placeholder="Budget target"
          aria-label="Budget target"
          className={fieldClass}
        />
      ) : null}
    </div>
  );
}
