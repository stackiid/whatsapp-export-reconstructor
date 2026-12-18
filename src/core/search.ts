import { finish, type Steps } from "./importWork";
/**
 * Search index and filtering. Everything runs locally on normalized text;
 * original text is always what gets displayed.
 */

import { normalizeForKey } from "./decoding";
import type { ChatDocument, ChatMessage, MessageType } from "./types";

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

export function attachmentSearchName(a: ChatMessage["attachments"][number]) {
  return a.linkedFilename && a.linkedFilename !== a.filename ? [a.filename,a.linkedFilename].filter(Boolean).join(" · ") : a.filename;
}

export function buildIndex(messages: ChatMessage[]): SearchIndex {
  return finish(buildIndexSteps(messages));
}

export function* buildIndexSteps(messages: ChatMessage[]): Steps<SearchIndex> {
  const started = Date.now();
  const entries: SearchEntry[] = [];
  const byId = new Map<string, SearchEntry>();
  for (let i = 0; i < messages.length; i += 1) {
    if (i % 512 === 0) yield;
    const m = messages[i];
    const entry: SearchEntry = {
      messageId: m.id,
      sequence: m.sequence,
      foldedBody: normalizeForKey(m.body),
      foldedSender: m.senderName ? normalizeForKey(m.senderName) : "",
      foldedFilenames: normalizeForKey(m.attachments.map(attachmentSearchName).filter(Boolean).join(" ")),
      senderId: m.senderId,
      timestampMs: m.timestampMs,
      type: m.type,
      isSystemEvent: m.isSystemEvent,
      hasMatchedMedia: m.attachments.some((a) => Boolean(a.entryId) || a.status === "matched"),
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
  mediaState: "any" | "with-media" | "without-media" | "missing-media" | "omitted-media" | "ambiguous-media" | "unsupported-media";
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
  /** Match ranges as UTF-16 offsets into the ORIGINAL message body. */
  ranges: [number, number][];
  /** One entry per attachment (same order as message.attachments), as offsets into that attachment's filename. */
  filenameRanges: [number, number][][];
}

export interface WorkspaceHit extends SearchHit {
  conversationId: string;
  conversationTitle: string;
}

export interface FoldMap {
  folded: string;
  /** For each folded UTF-16 unit, the start offset of the original code point it came from. */
  starts: number[];
  /** For each folded UTF-16 unit, the end offset (exclusive) of the original code point it came from. */
  ends: number[];
}

/**
 * Folds text exactly like normalizeForKey but remembers where every folded unit
 * came from, so matches can be highlighted in the original text even when
 * folding removes (directional marks, accents) or expands (ligatures) characters.
 */
export function foldWithMap(text: string): FoldMap {
  let folded = "";
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const len = cp > 0xffff ? 2 : 1;
    // ASCII folds to lower case exactly as normalizeForKey would; skipping the full normalization keeps long texts fast.
    const piece = cp < 128 ? text[i].toLowerCase() : normalizeForKey(text.slice(i, i + len));
    for (let k = 0; k < piece.length; k += 1) {
      starts.push(i);
      ends.push(i + len);
    }
    folded += piece;
    i += len;
  }
  return { folded, starts, ends };
}

/** Case/accent-insensitive matches of an already-folded needle, reported against the original text. */
export function findOriginalRanges(text: string, needle: string, cap = 200): [number, number][] {
  if (!needle || !text) return [];
  const { folded, starts, ends } = foldWithMap(text);
  const out: [number, number][] = [];
  let from = 0;
  for (let guard = 0; guard < cap; guard += 1) {
    const idx = folded.indexOf(needle, from);
    if (idx < 0) break;
    const end = idx + needle.length - 1;
    out.push([starts[idx], ends[end]]);
    from = idx + Math.max(1, needle.length);
  }
  return out;
}

export interface Snippet {
  text: string;
  ranges: [number, number][];
  leadingEllipsis: boolean;
  trailingEllipsis: boolean;
}

/**
 * Context window around the first match. Newlines/tabs become spaces one-for-one,
 * so offsets stay valid. Ranges are re-based to the snippet.
 */
export function makeSnippet(body: string, ranges: [number, number][], radius = 70, maxLength = 160): Snippet {
  const flat = body.replace(/[\r\n\t]/g, " ");
  if (flat.length <= maxLength) return { text: flat, ranges: ranges.filter(([s, e]) => e > s), leadingEllipsis: false, trailingEllipsis: false };
  const first = ranges[0]?.[0] ?? 0;
  let start = Math.max(0, first - radius);
  let end = Math.min(flat.length, start + maxLength);
  start = Math.max(0, end - maxLength);
  // Do not split a surrogate pair at either edge.
  if (start > 0 && /[\udc00-\udfff]/.test(flat[start])) start += 1;
  if (end < flat.length && /[\ud800-\udbff]/.test(flat[end - 1])) end -= 1;
  const rebased = ranges
    .map(([s, e]) => [Math.max(s, start) - start, Math.min(e, end) - start] as [number, number])
    .filter(([s, e]) => e > s);
  return { text: flat.slice(start, end), ranges: rebased, leadingEllipsis: start > 0, trailingEllipsis: end < flat.length };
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
    if (filters.mediaState === "omitted-media" && !message.attachments.some(a => a.status === "omitted")) continue;
    if (filters.mediaState === "missing-media" && !message.attachments.some((a) => a.status === "missing")) continue;
    if (filters.mediaState === "ambiguous-media" && !message.attachments.some((a) => a.status === "ambiguous")) continue;
    if (filters.mediaState === "unsupported-media" && !message.attachments.some((a) => a.status === "unsupported")) continue;

    let ranges: [number, number][] = [];
    let filenameRanges: [number, number][][] = [];
    if (terms.length > 0) {
      let allMatched = true;
      for (const term of terms) {
        const inBody = entry.foldedBody.includes(term);
        const inSender = filters.searchFilenames && entry.foldedSender.includes(term);
        const inFiles = filters.searchFilenames && entry.foldedFilenames.includes(term);
        if (!inBody && !inSender && !inFiles) {
          allMatched = false;
          break;
        }
      }
      if (!allMatched) continue;
      // Highlight offsets are computed on the original text, only for records that matched.
      for (const term of terms) ranges = ranges.concat(findOriginalRanges(message.body, term));
      ranges.sort((a, b) => a[0] - b[0]);
      if (filters.searchFilenames) {
        filenameRanges = message.attachments.map((att) => terms.flatMap((term) => findOriginalRanges(attachmentSearchName(att), term)));
      }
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


/**
 * Search across several conversations with the same filter semantics as
 * searchIndex. The limit applies to the combined result list; hits keep each
 * conversation's own record order, conversations in the order given.
 */
export function searchWorkspace(
  docs: ChatDocument[],
  indexes: Record<string, SearchIndex>,
  filters: SearchFilters,
  limit = 400,
): { hits: WorkspaceHit[]; scanned: number; truncated: boolean; durationMs: number; perConversation: Record<string, number> } {
  const started = Date.now();
  const hits: WorkspaceHit[] = [];
  const perConversation: Record<string, number> = {};
  let scanned = 0;
  let truncated = false;
  for (const doc of docs) {
    const index = indexes[doc.id];
    if (!index) continue;
    const remaining = limit - hits.length;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    const result = searchIndex(index, doc.messages, filters, remaining);
    scanned += result.scanned;
    perConversation[doc.id] = result.hits.length;
    for (const hit of result.hits) hits.push({ ...hit, conversationId: doc.id, conversationTitle: doc.title });
    if (result.truncated) {
      truncated = true;
      break;
    }
  }
  return { hits, scanned, truncated, durationMs: Date.now() - started, perConversation };
}
