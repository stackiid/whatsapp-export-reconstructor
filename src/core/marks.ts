/**
 * Reader marks: bookmarks, favorites and pins, plus reading position and last
 * opened time. Pure state helpers; persistence is a separate, opt-in concern.
 *
 * Message and conversation ids are deterministic LOCAL ids (`m-…`, `c-…`). They
 * are not WhatsApp identifiers, and a reference built from them only resolves
 * inside this application against the same imported archive.
 */

export type MarkKind = "bookmark" | "favorite" | "pin";

export interface ConversationMarks {
  bookmarks: string[];
  favorites: string[];
  pins: string[];
  /** Message id last read to, saved only when the user opted into persistence. */
  readingPosition?: string;
  lastOpenedAt?: string;
}

export type MarksState = Record<string, ConversationMarks>;

export const MAX_PINS = 50;

const FIELD: Record<MarkKind, "bookmarks" | "favorites" | "pins"> = { bookmark: "bookmarks", favorite: "favorites", pin: "pins" };

export const emptyMarks = (): ConversationMarks => ({ bookmarks: [], favorites: [], pins: [] });

export function marksFor(state: MarksState, conversationId: string): ConversationMarks {
  return state[conversationId] ?? emptyMarks();
}

export function hasMark(state: MarksState, conversationId: string, kind: MarkKind, messageId: string): boolean {
  return marksFor(state, conversationId)[FIELD[kind]].includes(messageId);
}

/** Returns a new state; never mutates. Pins are capped so the pinned list stays usable. */
export function toggleMark(state: MarksState, conversationId: string, kind: MarkKind, messageId: string): MarksState {
  const current = marksFor(state, conversationId);
  const field = FIELD[kind];
  const list = current[field];
  let next: string[];
  if (list.includes(messageId)) next = list.filter((id) => id !== messageId);
  else if (kind === "pin" && list.length >= MAX_PINS) return state;
  else next = [...list, messageId];
  return { ...state, [conversationId]: { ...current, [field]: next } };
}

export function setReadingPosition(state: MarksState, conversationId: string, messageId: string | undefined): MarksState {
  const current = marksFor(state, conversationId);
  return { ...state, [conversationId]: { ...current, readingPosition: messageId } };
}

export function touchOpened(state: MarksState, conversationId: string, at: string): MarksState {
  const current = marksFor(state, conversationId);
  return { ...state, [conversationId]: { ...current, lastOpenedAt: at } };
}

/** Drops marks that point at messages or conversations that no longer exist. */
export function pruneMarks(state: MarksState, valid: Map<string, Set<string>>): MarksState {
  const out: MarksState = {};
  for (const [conversationId, marks] of Object.entries(state)) {
    const ids = valid.get(conversationId);
    if (!ids) continue;
    out[conversationId] = {
      bookmarks: marks.bookmarks.filter((id) => ids.has(id)),
      favorites: marks.favorites.filter((id) => ids.has(id)),
      pins: marks.pins.filter((id) => ids.has(id)),
      readingPosition: marks.readingPosition && ids.has(marks.readingPosition) ? marks.readingPosition : undefined,
      lastOpenedAt: marks.lastOpenedAt,
    };
  }
  return out;
}

const REF_PREFIX = "wxr-local:";

/** Local reference text. It is NOT a URL and NOT a WhatsApp id. */
export function messageReference(conversationId: string, messageId: string): string {
  return `${REF_PREFIX}${conversationId}/${messageId}`;
}

export function parseMessageReference(text: string): { conversationId: string; messageId: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(REF_PREFIX)) return null;
  const [conversationId, messageId, ...rest] = trimmed.slice(REF_PREFIX.length).split("/");
  if (rest.length > 0 || !/^c-[\w-]+$/.test(conversationId ?? "") || !/^m-[\w-]+$/.test(messageId ?? "")) return null;
  return { conversationId, messageId };
}

/** Defensive parse of stored marks: anything malformed is dropped rather than trusted. */
export function sanitizeMarks(raw: unknown): MarksState {
  if (!raw || typeof raw !== "object") return {};
  const out: MarksState = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^c-[\w-]+$/.test(id) || !value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const ids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string" && /^m-[\w-]+$/.test(i)).slice(0, 5000) : []);
    out[id] = {
      bookmarks: ids(v.bookmarks),
      favorites: ids(v.favorites),
      pins: ids(v.pins).slice(0, MAX_PINS),
      readingPosition: typeof v.readingPosition === "string" && /^m-[\w-]+$/.test(v.readingPosition) ? v.readingPosition : undefined,
      lastOpenedAt: typeof v.lastOpenedAt === "string" && !Number.isNaN(Date.parse(v.lastOpenedAt)) ? v.lastOpenedAt : undefined,
    };
  }
  return out;
}

/** Rebuild only when marks change. Message positions come from the chat's own byId index. */
export function indexMarks(marks: ConversationMarks) {
  return {
    bookmark: new Set(marks.bookmarks),
    favorite: new Set(marks.favorites),
    pin: new Set(marks.pins),
    count: new Set([...marks.bookmarks, ...marks.pins, ...marks.favorites]).size,
  };
}
