/**
 * Export preparation: selection first (on the original ids), then optional
 * redaction, producing the document, messages and options every renderer uses.
 */

import type { ArchiveEntry, ChatDocument, ChatMessage } from "../types";
import {
  redactDocument,
  remapSelection,
  rulesActive,
  type ProtectedStrings,
  type RedactionResult,
  type RedactionRules,
} from "../redaction";
import type { ExportOptions } from "./options";
import { selectMessages } from "./serialize";

export interface PreparedExport {
  doc: ChatDocument;
  messages: ChatMessage[];
  options: ExportOptions;
  redaction?: RedactionResult;
  protectedStrings?: ProtectedStrings;
  rules?: RedactionRules;
}

/** Keep the complete participant dictionary while replacing mentions in a subset.
 * Only selected rows contribute to text and attachment removal counts. */
export function prepareExport(doc: ChatDocument, options: ExportOptions, rules?: RedactionRules): PreparedExport {
  const selected = selectMessages(doc, options);
  const subset = selected.length !== doc.messages.length;
  if (!rules || !rulesActive(rules)) {
    const scoped = scopedDocument(doc, selected, subset);
    return { doc: scoped, messages: selected, options };
  }
  const input = subset ? { ...doc, messages: selected, importSummary: { ...doc.importSummary, diagnostics: [] } } : doc;
  const redaction = redactDocument(input, rules);
  const { messages } = redaction.doc;
  const scoped = scopedDocument(redaction.doc, messages, subset);
  return {
    doc: scoped,
    messages,
    options: {
      ...options,
      meId: options.meId ? redaction.participantIdMap.get(options.meId) : undefined,
      selection: remapSelection(options.selection, redaction),
      anonymizeMediaNames: true,
    },
    redaction: { ...redaction, doc: scoped },
    rules,
    protectedStrings: redaction.protectedStrings,
  };
}

/** Entries referenced by a redacted document keep their original ids, so the same lookup map is used. */
export type EntryLookup = Map<string, ArchiveEntry>;

// Keep import totals as source provenance. Limit visible people, their counts and bounds to the selection.
function scopedDocument(doc: ChatDocument, messages: ChatMessage[], subset: boolean) {
  if (!subset) return doc;
  const people = new Map<string, { messageCount: number; firstSeenSequence: number }>();
  let firstTimestampIso: string | undefined, lastTimestampIso: string | undefined;
  for (const message of messages) {
    if (message.timestampIso) {
      firstTimestampIso ??= message.timestampIso;
      lastTimestampIso = message.timestampIso;
    }
    if (!message.senderId) continue;
    const stats = people.get(message.senderId) ?? { messageCount: 0, firstSeenSequence: message.sequence };
    stats.messageCount++;
    people.set(message.senderId, stats);
  }
  return {
    ...doc,
    messages,
    firstTimestampIso,
    lastTimestampIso,
    participants: doc.participants
      .filter((person) => people.has(person.id))
      .map((person) => ({ ...person, ...people.get(person.id) })),
    importSummary: { ...doc.importSummary, diagnostics: [] },
  };
}
