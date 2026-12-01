import type { ArchiveEntry } from "../types";
import type { PlatformAdapter, TextCandidate } from "./contracts";
import { whatsappAdapter } from "./whatsapp";

/**
 * Registered adapters in priority order. WhatsApp is the only verified adapter.
 * Do not add placeholder adapters for formats that are not implemented.
 */
const adapters: PlatformAdapter[] = [whatsappAdapter];

export function listAdapters(): readonly PlatformAdapter[] {
  return adapters;
}

export function getAdapter(id: string): PlatformAdapter | undefined {
  return adapters.find((a) => a.id === id);
}

/** Registers an adapter. Rejects duplicate ids so one adapter can never shadow another. */
export function registerAdapter(adapter: PlatformAdapter): void {
  if (adapters.some((a) => a.id === adapter.id)) {
    throw new Error(`An adapter with id "${adapter.id}" is already registered.`);
  }
  adapters.push(adapter);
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
      .sort((a, b) => b.score - a.score);
    if (candidates.length === 0) continue;
    if (!best || candidates[0].score > best.top) best = { selection: { adapter, candidates }, top: candidates[0].score };
  }
  return best?.selection ?? null;
}
