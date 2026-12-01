/**
 * Search index and filtering. Everything runs locally on normalized text;
 * original text is always what gets displayed.
 */

import { normalizeForKey } from "./decoding";
import type { ChatMessage, MessageType } from "./types";

export interface SearchEntry {
  messageId: string;
  sequence: number;
  foldedBody: string;
  foldedSender: string;
  foldedFilenames: string;
  senderId?: string;
  timestampMs?: number;
  type: MessageType;
  isSystemEvent: boolean;
  hasMatchedMedia: boolean;
}

export interface SearchIndex {
  entries: SearchEntry[];
  byId: Map<string, SearchEntry>;
  builtInMs: number;
  totalMessages: number;
}

export function buildIndex(messages: ChatMessage[]): SearchIndex {
  const started = Date.now();
  const entries: SearchEntry[] = [];
  const byId = new Map<string, SearchEntry>();
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    const entry: SearchEntry = {
      messageId: m.id,
      sequence: m.sequence,
      foldedBody: normalizeForKey(m.body),
      foldedSender: m.senderName ? normalizeForKey(m.senderName) : "",
      foldedFilenames: normalizeForKey(m.attachments.map((a) => a.filename).filter(Boolean).join(" ")),
      senderId: m.senderId,
      timestampMs: m.timestampMs,
      type: m.type,
      isSystemEvent: m.isSystemEvent,
      hasMatchedMedia: m.attachments.some((a) => a.status === "matched"),
    };
    entries[i] = entry;
    byId.set(entry.messageId, entry);
  }
  return { entries, byId, builtInMs: Date.now() - started, totalMessages: messages.length };
}

export interface SearchFilters {
  query: string;
  participantIds: string[];
  dateFrom?: number;
  dateTo?: number;
  types: MessageType[];
  mediaState: "any" | "with-media" | "without-media" | "missing-media";
  includeSystemEvents: boolean;
  searchFilenames: boolean;
}

export const EMPTY_FILTERS: SearchFilters = {
  query: "",
  participantIds: [],
  dateFrom: undefined,
  dateTo: undefined,
  types: [],
  mediaState: "any",
  includeSystemEvents: true,
  searchFilenames: true,
};

export interface SearchHit {
  messageId: string;
  sequence: number;
  ranges: [number, number][];
  filenameRanges: [number, number][];
}

/** Splits a query into terms; double-quoted parts are treated as one phrase. */
export function parseQuery(query: string): string[] {
  const terms: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) {
    const term = normalizeForKey((m[1] ?? m[2] ?? "").trim());
    if (term.length > 0) terms.push(term);
  }
  return terms;
}

export function findRanges(haystack: string, needle: string): [number, number][] {
  if (!needle) return [];
  const folded = normalizeForKey(haystack);
  const ranges: [number, number][] = [];
  let from = 0;
  for (let guard = 0; guard < 200; guard += 1) {
    const idx = folded.indexOf(needle, from);
    if (idx < 0) break;
    ranges.push([idx, idx + needle.length]);
    from = idx + Math.max(1, needle.length);
  }
  return ranges;
}

export function searchIndex(index: SearchIndex, messages: ChatMessage[], filters: SearchFilters, limit = 500): {
  hits: SearchHit[];
  scanned: number;
  truncated: boolean;
  durationMs: number;
} {
  const started = Date.now();
  const terms = parseQuery(filters.query);
  const hits: SearchHit[] = [];
  let scanned = 0;
  let truncated = false;

  for (const entry of index.entries) {
    scanned += 1;
    if (!filters.includeSystemEvents && entry.isSystemEvent) continue;
    if (filters.participantIds.length > 0) {
      if (!entry.senderId || !filters.participantIds.includes(entry.senderId)) continue;
    }
    if (filters.types.length > 0 && !filters.types.includes(entry.type)) continue;
    if (filters.dateFrom !== undefined && (entry.timestampMs === undefined || entry.timestampMs < filters.dateFrom)) continue;
    if (filters.dateTo !== undefined && (entry.timestampMs === undefined || entry.timestampMs > filters.dateTo)) continue;

    const message = messages[entry.sequence];
    if (filters.mediaState === "with-media" && !entry.hasMatchedMedia) continue;
    if (filters.mediaState === "without-media" && entry.hasMatchedMedia) continue;
    if (filters.mediaState === "missing-media" && !message.attachments.some((a) => a.status === "missing")) continue;

    let ranges: [number, number][] = [];
    let filenameRanges: [number, number][] = [];
    if (terms.length > 0) {
      let allMatched = true;
      for (const term of terms) {
        const bodyRanges = findRanges(entry.foldedBody, term);
        const senderRanges = filters.searchFilenames ? findRanges(entry.foldedSender, term) : [];
        const fileRanges = filters.searchFilenames ? findRanges(entry.foldedFilenames, term) : [];
        if (bodyRanges.length === 0 && senderRanges.length === 0 && fileRanges.length === 0) {
          allMatched = false;
          break;
        }
        ranges = ranges.concat(bodyRanges);
        filenameRanges = filenameRanges.concat(fileRanges);
      }
      if (!allMatched) continue;
      ranges.sort((a, b) => a[0] - b[0]);
    }

    hits.push({ messageId: entry.messageId, sequence: entry.sequence, ranges, filenameRanges });
    if (hits.length >= limit) {
      truncated = true;
      break;
    }
  }

  return { hits, scanned, truncated, durationMs: Date.now() - started };
}

export interface DayBucket {
  key: string;
  isoDate: string;
  label: string;
  count: number;
  firstSequence: number;
}

/** Groups messages into calendar days using the wall-clock timestamp only. */
export function buildDayBuckets(messages: ChatMessage[]): DayBucket[] {
  const buckets: DayBucket[] = [];
  let lastKey = "";
  for (const m of messages) {
    if (!m.timestampIso) continue;
    const key = m.timestampIso.slice(0, 10);
    if (key === lastKey) {
      buckets[buckets.length - 1].count += 1;
      continue;
    }
    lastKey = key;
    buckets.push({ key, isoDate: key, label: formatDayLabel(key), count: 1, firstSequence: m.sequence });
  }
  return buckets;
}

export function formatDayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const yesterday = new Date(today.getTime() - 86_400_000);
  const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  const weekday = date.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" });
  const monthDay = date.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  if (isoDate === todayKey) return "Today";
  if (isoDate === yesterdayKey) return "Yesterday";
  if (date.getUTCFullYear() === today.getFullYear()) return weekday;
  return `${weekday}, ${monthDay} ${y}`;
}

export function formatClock(iso?: string): string {
  if (!iso) return "";
  const time = iso.slice(11, 16);
  return time;
}

const pad = (n: number): string => String(n).padStart(2, "0");
