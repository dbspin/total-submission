import { arbeitnowAdapter } from "./adapters/arbeitnow";
import { artsJobsAdapter } from "./adapters/artsjobs";
import { iftnAdapter } from "./adapters/iftn";
import { jobsAcUkAdapter } from "./adapters/jobs-ac-uk";
import { jobsGeAdapter } from "./adapters/jobs-ge";
import { pafAdapter } from "./adapters/paf";
import { placeFeedJobsAdapter } from "../feeds/adapters";
import type { JobBoardAdapter } from "../scrapers/types";

/** Job board adapters, addressable by `sources.adapter_key`. */
export const JOB_BOARD_ADAPTERS: Record<string, JobBoardAdapter> = {
  iftn_jobs: iftnAdapter,
  paf_jobs: pafAdapter,
  artsjobs: artsJobsAdapter,
  jobs_ac_uk: jobsAcUkAdapter,
  arbeitnow: arbeitnowAdapter,
  jobs_ge: jobsGeAdapter,
  place_feed_jobs: placeFeedJobsAdapter,
};

export function getJobBoardAdapter(key: string | null | undefined): JobBoardAdapter | null {
  if (!key) return null;
  return JOB_BOARD_ADAPTERS[key] ?? null;
}

export const JOB_BOARD_KEYS = Object.keys(JOB_BOARD_ADAPTERS);
