import { runSteps } from "./importWork";
import { buildChatDocument, parseConversationSteps, sourceReview } from "./parser";
import type { PerSourceOverride } from "./pipeline";
import type { ChatDocument } from "./types";
import { MAX_PINS, sanitizeMarks, type ConversationMarks, type MarksState } from "./marks";

export function reviewKey(doc: ChatDocument) {
  return `${doc.sourceArchiveId}::${doc.importSummary.sourceFilePath}`;
}

export function applied(doc: ChatDocument): PerSourceOverride {
  return {
    platform: doc.detection.originConfirmed ? doc.sourcePlatform : "auto",
    dateOrder: doc.detection.dateState === "confirmed" ? doc.detection.dateOrder : "auto",
    partial: doc.historyScope === "partial",
  };
}

export function hasChanges(doc: ChatDocument, draft?: PerSourceOverride) {
  if (!draft) return false;
  const current = applied(doc);
  return Object.entries(draft).some(([k,v]) => v !== current[k as keyof PerSourceOverride]);
}

export function sanitizeReview(raw: unknown, archiveId: string | null) {
  const result: Record<string, PerSourceOverride> = {};
  if (!archiveId || !raw || typeof raw !== "object") return result;
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(`${archiveId}::`) || !value || typeof value !== "object") continue;
    const { platform, dateOrder, partial } = value;
    if (!["auto","android","ios","web"].includes(platform) || !["auto","DD/MM/YYYY","MM/DD/YYYY","YYYY/MM/DD"].includes(dateOrder)) continue;
    result[key] = { platform, dateOrder, partial: partial === true };
  }
  return result;
}

/** Date and origin corrections never require reopening media or a second source. */
export async function reparseSource(doc: ChatDocument, change: PerSourceOverride, check: () => void) {
  const previous = sourceReview(doc);
  if (!previous) throw new Error("Reopen the original file to review this transcript.");
  const started = Date.now();
  const parsed = await runSteps(parseConversationSteps(previous.lines.join("\n"), { ...previous.options, ...change }), check);
  const summary = doc.importSummary;
  const next = buildChatDocument(parsed, {
    ...summary, sourceFileName: summary.sourceFileName, sourceFilePath: summary.sourceFilePath,
    idSalt: doc.sourceArchiveId, parseDurationMs: Date.now()-started,
  });
  for (let i = 0; i < Math.max(next.messages.length,doc.messages.length); i++) {
    const a = doc.messages[i], b = next.messages[i];
    if (!a || !b || a.id !== b.id || a.sourceLineStart !== b.sourceLineStart || a.sourceLineEnd !== b.sourceLineEnd) {
      const range = (m: typeof a | undefined) => m ? `lines ${m.sourceLineStart}–${m.sourceLineEnd}` : "absent";
      throw new Error(`Record ${i+1} changed from ${range(a)} to ${range(b)}. Kept the original records and marks. Review the source before reimporting.`);
    }
    b.attachments = a.attachments;
    b.type = a.type;
  }
  return next;
}

type Ranges = Record<string,string>;
function targets(m: ConversationMarks) {
  return [...m.bookmarks, ...m.pins, ...m.favorites, ...(m.readingPosition ? [m.readingPosition] : [])];
}
function rangesFor(doc: ChatDocument, marks: ConversationMarks): Ranges {
  const ranges: Ranges = {};
  for (const id of targets(marks)) {
    const seq = Number(id.split("-")[1]);
    const m = doc.messages[seq];
    if (m?.id === id) ranges[id] = `${m.sourceLineStart}-${m.sourceLineEnd}`;
  }
  return ranges;
}
export function packMarks(docs: ChatDocument[], marks: MarksState, held: MarksState) {
  return Object.fromEntries(docs.filter(doc => marks[doc.id] || held[doc.id]).map(doc => {
    const m = marks[doc.id];
    return [doc.id, { ...m, ranges: m ? rangesFor(doc,m) : {}, pending: held[doc.id] }];
  }));
}

export function restoreMarks(docs: ChatDocument[], raw: unknown) {
  const clean = sanitizeMarks(raw);
  const records = raw as Record<string, { ranges?: Ranges; pending?: unknown }>;
  const marks: MarksState = {}, held: MarksState = {};
  for (const doc of docs) {
    const id = doc.id, m = clean[id];
    if (!m) continue;
    const previous = records[id];
    const ranges = rangesFor(doc,m);
    if (targets(m).some(key => !ranges[key] || ranges[key] !== previous.ranges?.[key])) {
      held[id] = m;
    } else {
      marks[id] = m;
      const pending = sanitizeMarks({ [id]: previous.pending })[id];
      if (pending) held[id] = pending;
    }
  }
  return { marks, held };
}

export function recoverMarks(doc: ChatDocument, old: ConversationMarks, current?: ConversationMarks) {
  const valid = rangesFor(doc,old);
  const merge = (key: "bookmarks" | "pins" | "favorites") =>
    [...new Set([...(current?.[key] ?? []), ...old[key].filter(id => valid[id])])];
  return {
    bookmarks: merge("bookmarks"), pins: merge("pins").slice(0,MAX_PINS), favorites: merge("favorites"),
    readingPosition: current?.readingPosition ?? (old.readingPosition && valid[old.readingPosition] ? old.readingPosition : undefined),
    lastOpenedAt: current?.lastOpenedAt ?? old.lastOpenedAt,
  };
}
