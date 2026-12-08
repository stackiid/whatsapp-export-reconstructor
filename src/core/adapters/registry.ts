import type { ArchiveEntry } from "../types";
import type { AdapterReview, PlatformAdapter, TextCandidate } from "./contracts";
import { whatsappAdapter } from "./whatsapp";

/**
 * Registered adapters in priority order. WhatsApp is the only verified adapter.
 * Do not add placeholder adapters for formats that are not implemented.
 */
const adapters: PlatformAdapter[] = [whatsappAdapter];
/** Built-in adapters ship with the application; their pending maintainer sign-offs are tracked in the release checklist. */
const BUILT_IN_IDS = new Set(adapters.map((a) => a.id));

export function listAdapters(): readonly PlatformAdapter[] {
  return adapters;
}

export function getAdapter(id: string): PlatformAdapter | undefined {
  return adapters.find((a) => a.id === id);
}

const REVIEW_KEYS: (keyof AdapterReview)[] = [
  "sampleFormatDocumentation",
  "legalAndTermsReview",
  "deterministicDetection",
  "parserSpecification",
  "normalizationMapping",
  "unsupportedFieldBehavior",
  "privacyReview",
  "securityReview",
  "unitFixtures",
  "regressionTests",
  "compatibilityReport",
];

/** Returns every reason the adapter may not be registered. Empty means it is acceptable. */
export function validateAdapter(adapter: PlatformAdapter): string[] {
  const errors: string[] = [];
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(adapter.id)) errors.push("id must be 2-32 lower-case letters, digits or hyphens, starting with a letter");
  if (!adapter.label?.trim()) errors.push("label is required");
  if (!/^\d+\.\d+\.\d+$/.test(adapter.version ?? "")) errors.push("version must be a semantic version such as 1.0.0");
  if (adapter.status !== "verified" && adapter.status !== "experimental") errors.push('status must be "verified" or "experimental"');
  for (const fn of ["scoreTextEntry", "sampleRecognition", "parse"] as const) {
    if (typeof adapter[fn] !== "function") errors.push(`${fn} must be a function`);
  }
  const review = adapter.review as Partial<AdapterReview> | undefined;
  if (!review) errors.push("review record is required");
  else {
    for (const key of REVIEW_KEYS) {
      const item = review[key];
      if (!item || !item.ref?.trim() || !item.summary?.trim()) errors.push(`review.${key} needs a ref and a summary`);
    }
    const legal = review.legalAndTermsReview;
    if (legal && (!legal.reviewedBy?.trim() || !/^(\d{4}-\d{2}-\d{2}|pending)$/.test(legal.reviewedOn ?? ""))) errors.push('review.legalAndTermsReview needs reviewedBy and reviewedOn (YYYY-MM-DD, or "pending")');
    if (legal?.reviewedOn === "pending" && adapter.status === "verified" && !BUILT_IN_IDS.has(adapter.id)) errors.push('a "verified" adapter needs a confirmed legal and terms review date, not "pending"');
  }
  return errors;
}

/** Registers an adapter. Rejects incomplete reviews and duplicate ids so one adapter can never shadow another. */
export function registerAdapter(adapter: PlatformAdapter): void {
  const errors = validateAdapter(adapter);
  if (errors.length > 0) throw new Error(`Adapter "${adapter?.id ?? "?"}" rejected: ${errors.join("; ")}`);
  if (adapters.some((a) => a.id === adapter.id)) {
    throw new Error(`An adapter with id "${adapter.id}" is already registered.`);
  }
  adapters.push(adapter);
}

/** Only verified adapters may be described to users as supported. */
export function listVerifiedAdapters(): readonly PlatformAdapter[] {
  return adapters.filter((a) => a.status === "verified");
}

/** Adapters whose legal and terms review is still waiting for the maintainer. Release must not proceed while this is non-empty. */
export function adaptersPendingLegalReview(): string[] {
  return adapters.filter((a) => a.review.legalAndTermsReview.reviewedOn === "pending").map((a) => a.id);
}

export function supportedPlatformLabels(): string[] {
  return listVerifiedAdapters().map((a) => a.label);
}

/** Test seam: removes an adapter added by registerAdapter. Built-ins cannot be removed. */
export function unregisterAdapter(id: string): void {
  const index = adapters.findIndex((a) => a.id === id);
  if (index > 0) adapters.splice(index, 1);
}

export interface AdapterSelection {
  adapter: PlatformAdapter;
  candidates: TextCandidate[];
}

/**
 * Picks the adapter whose best candidate scores highest. Ties go to the earlier
 * registered adapter, so selection is deterministic.
 */
export function selectAdapter(entries: ArchiveEntry[]): AdapterSelection | null {
  let best: { selection: AdapterSelection; top: number } | null = null;
  for (const adapter of adapters) {
    const candidates = entries
      .map((e) => adapter.scoreTextEntry(e))
      .filter((c) => c.score > 0)
      // Ties are broken by path so the result never depends on the order entries were listed.
      .sort((a, b) => b.score - a.score || (a.entry.path < b.entry.path ? -1 : a.entry.path > b.entry.path ? 1 : 0));
    if (candidates.length === 0) continue;
    if (!best || candidates[0].score > best.top) best = { selection: { adapter, candidates }, top: candidates[0].score };
  }
  return best?.selection ?? null;
}
