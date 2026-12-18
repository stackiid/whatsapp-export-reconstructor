import type { RecordRef } from "./workspace";
import { finish, yieldToInput, type Steps } from "./importWork";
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
  days: Map<string, { firstSequence: number; count: number }>;
  dayBreaks: Set<number>;
  participants: Map<string, number[]>;
  attachments: number[];
  links: { sequence: number; text: string }[];
  diagnosticCount: number;
}

export function attachmentSearchName(a: ChatMessage["attachments"][number]) {
  return a.linkedFilename && a.linkedFilename !== a.filename
    ? [a.filename, a.linkedFilename].filter(Boolean).join(" · ")
    : a.filename;
}

export function buildIndex(messages: ChatMessage[]): SearchIndex {
  return finish(buildIndexSteps(messages));
}

export function* buildIndexSteps(messages: ChatMessage[]): Steps<SearchIndex> {
  const started = Date.now();
  const entries: SearchEntry[] = [];
  const byId = new Map<string, SearchEntry>();
  const days: SearchIndex["days"] = new Map();
  const dayBreaks = new Set<number>();
  const participants: SearchIndex["participants"] = new Map();
  const attachments: number[] = [];
  const links: SearchIndex["links"] = [];
  let diagnosticCount = 0;
  for (let i = 0; i < messages.length; i += 1) {
    if (i % 512 === 0) yield;
    const m = messages[i];
    const day = m.timestampIso?.slice(0, 10);
    if (day) {
      if (day !== messages[i - 1]?.timestampIso?.slice(0, 10)) dayBreaks.add(m.sequence);
      const bucket = days.get(day);
      if (bucket) bucket.count++;
      else days.set(day, { firstSequence: m.sequence, count: 1 });
    }
    if (m.senderId) {
      const positions = participants.get(m.senderId) ?? [];
      positions.push(m.sequence);
      participants.set(m.senderId, positions);
    }
    if (m.attachments.length) attachments.push(m.sequence);
    // Treat web addresses as inert transcript text. Never fetch or render a preview.
    for (const match of m.body.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"\u200e\u200f]+/giu)) {
      links.push({ sequence: m.sequence, text: match[0].replace(/[.,!?:;،۔]+$/u, "") });
    }
    diagnosticCount += m.diagnostics?.length ?? 0;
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
  return {
    entries,
    byId,
    days,
    dayBreaks,
    participants,
    attachments,
    links,
    diagnosticCount,
    builtInMs: Date.now() - started,
    totalMessages: messages.length,
  };
}

export interface SearchFilters {
  query: string;
  participantIds: string[];
  dateFrom?: number;
  dateTo?: number;
  types: MessageType[];
  mediaState:
    | "any"
    | "with-media"
    | "without-media"
    | "missing-media"
    | "omitted-media"
    | "ambiguous-media"
    | "unsupported-media";
  includeSystemEvents: boolean;
  searchFilenames: boolean;
  filename?: string;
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
  /** For each folded UTF-16 unit, the start offset of the original grapheme it came from. */
  starts: number[];
  /** For each folded UTF-16 unit, the end offset (exclusive) of the original grapheme it came from. */
  ends: number[];
}

/**
 * Folds text exactly like normalizeForKey but remembers where every folded unit
 * came from, so matches can be highlighted in the original text even when
 * folding removes (directional marks, accents) or expands (ligatures) characters.
 */
const segments = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

function* clusters(text: string) {
  if (segments) {
    yield* segments.segment(text);
    return;
  }
  // Older engines: keep combining marks, flags, modifiers and ZWJ emoji attached.
  for (const m of text.matchAll(/(?:\p{Regional_Indicator}{2}|.)(?:\p{Mark}|\p{Emoji_Modifier}|\u200d.)*/gsu)) {
    yield { segment: m[0], index: m.index! };
  }
}

export function foldWithMap(text: string): FoldMap {
  const starts: number[] = [],
    ends: number[] = [];
  for (const { segment, index } of clusters(text)) {
    const length = normalizeForKey(segment).length;
    for (let k = 0; k < length; k++) {
      starts.push(index);
      ends.push(index + segment.length);
    }
  }
  return { folded: normalizeForKey(text), starts, ends };
}

/** Case/accent-insensitive matches of an already-folded needle, reported against the original text. */
export function findOriginalRanges(text: string, needle: string, cap = 200): [number, number][] {
  if (!needle || !text) return [];
  const simple = /^\p{ASCII}*$/u.test(text);
  const folded = normalizeForKey(text);
  if (!folded.includes(needle)) return [];
  const offsets = simple ? null : foldWithMap(text);
  const out: [number, number][] = [];
  let from = 0;
  for (let guard = 0; guard < cap; guard += 1) {
    const idx = folded.indexOf(needle, from);
    if (idx < 0) break;
    const end = idx + needle.length - 1;
    out.push(offsets ? [offsets.starts[idx], offsets.ends[end]] : [idx, end + 1]);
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
  if (flat.length <= maxLength)
    return { text: flat, ranges: ranges.filter(([s, e]) => e > s), leadingEllipsis: false, trailingEllipsis: false };
  const first = ranges[0]?.[0] ?? 0;
  let start = Math.max(0, first - radius);
  let end = Math.min(flat.length, start + maxLength);
  start = Math.max(0, end - maxLength);
  // Keep the snippet edges on grapheme boundaries too.
  if (/\P{ASCII}/u.test(flat)) {
    if (segments) {
      const map = segments.segment(flat);
      const left = map.containing(start);
      if (left && left.index < start) start = left.index + left.segment.length;
      end = map.containing(end)?.index ?? end;
    } else {
      for (const { index, segment } of clusters(flat)) {
        if (index < start && start < index + segment.length) start = index + segment.length;
        if (index < end && end < index + segment.length) end = index;
        if (index >= end) break;
      }
    }
    if (ranges[0] && end <= ranges[0][0]) end = ranges[0][1];
  }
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

export function findRanges(text: string, needle: string) {
  return findOriginalRanges(text, needle);
}

export function participantKey(conversationId: string, senderId: string) {
  return conversationId + "/" + senderId;
}

function matcher(filters: SearchFilters, conversationId = "") {
  const terms = parseQuery(filters.query);
  const filename = normalizeForKey(filters.filename?.trim() ?? "");
  const people = new Set(filters.participantIds);
  return (entry: SearchEntry, message: ChatMessage) => {
    if (!filters.includeSystemEvents && entry.isSystemEvent) return false;
    if (
      people.size &&
      (!entry.senderId || !(people.has(entry.senderId) || people.has(participantKey(conversationId, entry.senderId))))
    )
      return false;
    if (filters.types.length && !filters.types.includes(entry.type)) return false;
    if (filters.dateFrom !== undefined && (entry.timestampMs === undefined || entry.timestampMs < filters.dateFrom))
      return false;
    if (filters.dateTo !== undefined && (entry.timestampMs === undefined || entry.timestampMs > filters.dateTo)) return false;
    if (filename && !message.attachments.some((a) => normalizeForKey(attachmentSearchName(a)).includes(filename))) return false;
    const state = filters.mediaState;
    if (state === "with-media" && !entry.hasMatchedMedia) return false;
    if (state === "without-media" && entry.hasMatchedMedia) return false;
    if (
      state !== "any" &&
      state !== "with-media" &&
      state !== "without-media" &&
      !message.attachments.some((a) => a.status + "-media" === state)
    )
      return false;
    return terms.every(
      (term) =>
        entry.foldedBody.includes(term) ||
        entry.foldedSender.includes(term) ||
        (filters.searchFilenames && entry.foldedFilenames.includes(term)),
    );
  };
}

/** Only visible hits need grapheme maps. The complete result set holds small scoped references. */
export function describeHit(message: ChatMessage, filters: SearchFilters): SearchHit {
  const terms = parseQuery(filters.query);
  const fileTerms = filters.searchFilenames ? [...terms] : [];
  if (filters.filename?.trim()) fileTerms.push(normalizeForKey(filters.filename.trim()));
  return {
    sequence: message.sequence,
    messageId: message.id,
    ranges: terms.flatMap((t) => findOriginalRanges(message.body, t)).sort((a, b) => a[0] - b[0]),
    filenameRanges: message.attachments.map((a) => fileTerms.flatMap((t) => findOriginalRanges(attachmentSearchName(a), t))),
  };
}

export function searchIndex(
  index: SearchIndex,
  messages: ChatMessage[],
  filters: SearchFilters,
  limit = Infinity,
  conversationId = "",
) {
  const started = Date.now(),
    matches = matcher(filters, conversationId);
  const hits: SearchHit[] = [];
  let scanned = 0,
    truncated = false;
  for (const entry of index.entries) {
    scanned++;
    const message = messages[entry.sequence];
    if (!matches(entry, message)) continue;
    if (hits.length >= limit) {
      truncated = true;
      break;
    }
    hits.push(describeHit(message, filters));
  }
  return { hits, scanned, truncated, durationMs: Date.now() - started };
}

export const PAGE_SIZE = 50;
export interface MatchSet {
  hits: readonly RecordRef[];
  scanned: number;
  durationMs: number;
}

export async function countMatches(
  docs: ChatDocument[],
  indexes: Record<string, SearchIndex>,
  filters: SearchFilters,
  signal: AbortSignal,
  progress: (count: number, scanned: number, firstPage: readonly RecordRef[]) => void,
): Promise<MatchSet | null> {
  const started = performance.now(),
    hits: RecordRef[] = [];
  let scanned = 0,
    slice = started;
  for (const doc of docs) {
    const index = indexes[doc.id];
    if (!index) continue;
    const matches = matcher(filters, doc.id);
    for (const entry of index.entries) {
      if (signal.aborted) return null;
      scanned++;
      const matched = matches(entry, doc.messages[entry.sequence]);
      if (matched) hits.push({ conversationId: doc.id, messageId: entry.messageId, sequence: entry.sequence });
      if (
        (matched && hits.length === PAGE_SIZE) ||
        (scanned % 512 === 0 && performance.now() - slice >= 8) ||
        scanned % 16384 === 0
      ) {
        progress(hits.length, scanned, hits.slice(0, PAGE_SIZE));
        await yieldToInput();
        slice = performance.now();
      }
    }
  }
  return signal.aborted ? null : { hits, scanned, durationMs: Math.round(performance.now() - started) };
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
  const buckets = new Map<string, DayBucket>();
  for (const m of messages) {
    const key = m.timestampIso?.slice(0, 10);
    if (!key) continue;
    const prior = buckets.get(key);
    if (prior) prior.count++;
    else buckets.set(key, { key, isoDate: key, label: formatDayLabel(key), count: 1, firstSequence: m.sequence });
  }
  return [...buckets.values()];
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
  if (date.getUTCFullYear() === today.getFullYear()) return weekday + ", " + monthDay;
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
  limit = Infinity,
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
    const result = searchIndex(index, doc.messages, filters, remaining, doc.id);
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
