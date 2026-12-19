/**
 * Conversation library: row model, sorting and filtering. Pure functions so the
 * behavior is testable without React.
 */

import type { ChatDocument } from "./types";
import type { MarksState } from "./marks";

export type LibrarySort = "name" | "import-date" | "message-count" | "platform";
export type LibraryHealth = "healthy" | "warnings" | "problems" | "failed" | "unknown";

export interface LibraryArchiveInfo {
  id: string;
  fileName: string;
  importedAt?: string;
  health: LibraryHealth;
  conversationIds: string[];
}

export interface LibraryRow {
  conversationId: string;
  title: string;
  participants: string;
  kind: ChatDocument["kind"];
  platform: ChatDocument["sourcePlatform"];
  messageCount: number;
  mediaCount: number;
  marked?: boolean;
  archiveId?: string;
  archiveName: string;
  importedAt?: string;
  health: LibraryHealth;
  lastOpenedAt?: string;
  firstDate?: string;
  lastDate?: string;
}

export const CHAT_FILTERS = ["All","Groups","Marked","With media"] as const;
export type ChatFilter = typeof CHAT_FILTERS[number];
export interface LibraryFilter {
  category?: ChatFilter;
  platform: "all" | ChatDocument["sourcePlatform"];
  health: "all" | LibraryHealth;
  text: string;
}

export const EMPTY_LIBRARY_FILTER: LibraryFilter = { category: "All", platform: "all", health: "all", text: "" };

export function buildLibraryRows(conversations: ChatDocument[], archives: LibraryArchiveInfo[], marks: MarksState): LibraryRow[] {
  const archiveByConversation = new Map<string, LibraryArchiveInfo>();
  for (const a of archives) for (const id of a.conversationIds) archiveByConversation.set(id, a);
  return conversations.map((doc) => {
    const archive = archiveByConversation.get(doc.id);
    const saved = marks[doc.id];
    return {
      conversationId: doc.id,
      title: doc.title,
      participants: doc.participants.map((p) => p.displayName).join(", "),
      kind: doc.kind,
      platform: doc.sourcePlatform,
      messageCount: doc.importSummary.messageCount,
      mediaCount: doc.importSummary.attachmentsLinked,
      marked: !!(saved?.pins.length || saved?.favorites.length || saved?.bookmarks.length),
      archiveId: archive?.id,
      archiveName: archive?.fileName ?? doc.importSummary.sourceFileName,
      importedAt: archive?.importedAt,
      health: archive?.health ?? "unknown",
      lastOpenedAt: marks[doc.id]?.lastOpenedAt,
      firstDate: doc.firstTimestampIso?.slice(0, 10),
      lastDate: doc.lastTimestampIso?.slice(0, 10),
    };
  });
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Stable: ties fall back to title then conversation id, so ordering is deterministic. */
export function sortRows(rows: LibraryRow[], sort: LibrarySort): LibraryRow[] {
  const tie = (a: LibraryRow, b: LibraryRow) => collator.compare(a.title, b.title) || (a.conversationId < b.conversationId ? -1 : 1);
  const copy = [...rows];
  switch (sort) {
    case "name":
      return copy.sort(tie);
    case "import-date":
      // Newest import first; rows without a date sort last.
      return copy.sort((a, b) => (b.importedAt ?? "").localeCompare(a.importedAt ?? "") || tie(a, b));
    case "message-count":
      return copy.sort((a, b) => b.messageCount - a.messageCount || tie(a, b));
    case "platform":
      return copy.sort((a, b) => a.platform.localeCompare(b.platform) || tie(a, b));
  }
}

export function filterRows(rows: LibraryRow[], filter: LibraryFilter): LibraryRow[] {
  const needle = filter.text.trim().toLocaleLowerCase();
  return rows.filter((r) => {
    if (filter.category==="Groups" && r.kind!=="group")return false;
    if (filter.category==="Marked" && !r.marked)return false;
    if (filter.category==="With media" && !r.mediaCount)return false;
    if (filter.platform !== "all" && r.platform !== filter.platform) return false;
    if (filter.health !== "all" && r.health !== filter.health) return false;
    if (needle && !`${r.title} ${r.participants} ${r.archiveName}`.toLocaleLowerCase().includes(needle)) return false;
    return true;
  });
}

export interface StorageUsage {
  supported: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}

/** Explicit storage usage from the browser's storage estimate; unsupported browsers say so. */
export async function readStorageUsage(): Promise<StorageUsage> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate) return { supported: false };
    return { supported: true, usageBytes: estimate.usage, quotaBytes: estimate.quota };
  } catch {
    return { supported: false };
  }
}

/** A record id can repeat verbatim in another transcript. Never use it alone in workspace state. */
export interface RecordRef {
  conversationId: string;
  messageId: string;
  sequence: number;
}

export function byConversation(records: readonly RecordRef[]) {
  const groups = new Map<string, string[]>();
  for (const r of records) {
    const ids = groups.get(r.conversationId) ?? [];
    ids.push(r.messageId);
    groups.set(r.conversationId, ids);
  }
  return groups;
}

export interface ReaderAnchor {
  messageId: string;
  offset: number;
  start?: number;
}

export const WINDOW_SIZE = 96;
export function windowStart(length: number, target: number) {
  return Math.max(0, Math.min(length - WINDOW_SIZE, target - WINDOW_SIZE / 2));
}
