/**
 * Platform adapter contract.
 *
 * An adapter owns everything that is specific to one export format:
 * recognising its text files, decoding conventions, parsing records, and
 * mapping them into the normalized `ChatDocument`. Generic code (pipeline,
 * search, analytics, export, UI) talks only to this interface.
 *
 * Adding a platform means adding a folder under `core/adapters/` and one line in
 * `registry.ts`. It must not touch any other adapter. Do not register an adapter
 * for a format that has not been inspected, specified and tested.
 */

import type { ParseResult } from "../parser";
import type { ArchiveEntry, DateOrder, Platform } from "../types";

export interface TextCandidate {
  entry: ArchiveEntry;
  score: number;
  reasons: string[];
}

export interface AdapterParseInput {
  text: string;
  entry: ArchiveEntry;
  containerName?: string;
  siblingNames: string[];
  mediaPresent: boolean;
  encoding: string;
  platform: Platform | "auto";
  dateOrder: DateOrder | "auto";
  evidence: string[];
}

/** One required review item: where the evidence lives and a one-line statement of the outcome. */
export interface ReviewItem {
  /** Repository-relative path of the document, fixture or test that holds the evidence. */
  ref: string;
  summary: string;
}

/**
 * The eleven items every adapter must supply before it can be registered. An adapter
 * for a format that has not been inspected and tested must not be registered at all.
 */
export interface AdapterReview {
  sampleFormatDocumentation: ReviewItem;
  legalAndTermsReview: ReviewItem & { reviewedBy: string; reviewedOn: string };
  deterministicDetection: ReviewItem;
  parserSpecification: ReviewItem;
  normalizationMapping: ReviewItem;
  unsupportedFieldBehavior: ReviewItem;
  privacyReview: ReviewItem;
  securityReview: ReviewItem;
  unitFixtures: ReviewItem;
  regressionTests: ReviewItem;
  compatibilityReport: ReviewItem;
}

export type AdapterStatus = "verified" | "experimental";

export interface PlatformAdapter {
  /** Stable machine id, e.g. "whatsapp". Written to reports and manifests. */
  readonly id: string;
  readonly label: string;
  /** Version of this adapter's parsing rules; recorded in reports. */
  readonly version: string;
  /** "verified" adapters are the only ones the product may describe as supported. */
  readonly status: AdapterStatus;
  readonly review: AdapterReview;
  /** Rank a text entry as a conversation file. score <= 0 means "not mine". */
  scoreTextEntry(entry: ArchiveEntry): TextCandidate;
  /** Cheap structural check on decoded text: how many sampled lines look like this platform's records. */
  sampleRecognition(text: string): { hits: number; samples: number };
  /** Parse decoded text into platform-neutral records. */
  parse(input: AdapterParseInput): ParseResult;
}
