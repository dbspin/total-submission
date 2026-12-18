import type {
  Discipline,
  JobContractType,
  JobCountry,
  JobSeniority,
  OpportunityKind,
  OpportunityStatus,
} from "../db/schema";

/** One opportunity as a source page describes it, before it touches the database. */
export type ScrapedOpportunity = {
  title: string;
  /** Absolute URL of the scheme/deadline page. Doubles as the per-source identity. */
  url: string;
  kind: OpportunityKind;
  summary?: string;
  disciplines?: Discipline[];
  status: OpportunityStatus;
  opensAt?: Date | null;
  closesAt?: Date | null;
  /** Verbatim deadline text from the page, e.g. "Closing: 19 Nov" or "5 pm". */
  deadlineNote?: string;
  /** 1 = parsed with certainty. Below 1 flags the row for a human look. */
  confidence: number;
  /** Free-text audience/eligibility note if the source publishes one. */
  eligibilityMd?: string;
};

export type FetchContext = {
  /** Conditional-GET cache validators from the last successful fetch. */
  etag?: string | null;
  lastModified?: string | null;
  fetchImpl?: typeof fetch;
};

export type FetchResult = {
  html: string;
  etag?: string | null;
  lastModified?: string | null;
  notModified: boolean;
};

export type SourceAdapter = {
  key: string;
  label: string;
  /** Human-facing explanation shown when parsing looks broken. */
  notes?: string;
  /** `config` is the source's own settings; built-in adapters ignore it. */
  fetch(ctx: FetchContext, config?: Record<string, string>): Promise<FetchResult>;
  parse(html: string, pageUrl: string, config?: Record<string, string>): ScrapedOpportunity[];
};

/* ------------------------------------------------------------------ */
/* Job boards                                                          */
/* ------------------------------------------------------------------ */

/** One posting as a board describes it, before normalisation. */
export type ScrapedJob = {
  externalId?: string;
  title: string;
  employer?: string;
  url: string;
  /** Board's declared country; `normalise.ts` may refine it from location text. */
  country: JobCountry;
  region?: string;
  city?: string;
  remote?: boolean;
  salaryText?: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  contractType?: JobContractType;
  seniority?: JobSeniority;
  postedAt?: Date | null;
  expiresAt?: Date | null;
  description?: string;
  /**
   * Board-declared category, used for recall where keyword matching is blind —
   * a Georgian advert for a director says რეჟისორი, not "director".
   */
  categoryHint?: string;
};

/** Transport-agnostic result: HTML, JSON and RSS all arrive as text. */
export type DocumentResult = {
  body: string;
  etag?: string | null;
  lastModified?: string | null;
  notModified: boolean;
};

export type JobBoardAdapter = {
  key: string;
  label: string;
  transport: "html" | "json" | "rss";
  notes?: string;
  /**
   * Arts-focused boards only carry arts-sector roles, so their postings get a
   * relevance prior. General boards must match a keyword to score at all.
   */
  focus?: "arts" | "general";
  /** Per-board settings merged into `sources.config_json`. */
  defaultConfig?: Record<string, string>;
  /** How many listing pages to walk (default 1). */
  pages?: number;
  fetch(ctx: FetchContext, config: Record<string, string>): Promise<DocumentResult>;
  /** Used for pages 2..n when `pages` is greater than 1. */
  fetchPage?(ctx: FetchContext, page: number): Promise<DocumentResult>;
  parse(body: string, board: { url: string; config: Record<string, string> }): ScrapedJob[];
};
