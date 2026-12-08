/**
 * Export preparation: selection first (on the original ids), then optional
 * redaction, producing the document, messages and options every renderer uses.
 */

import type { ArchiveEntry, ChatDocument, ChatMessage } from "../types";
import { redactDocument, remapSelection, rulesActive, type ProtectedStrings, type RedactionResult, type RedactionRules } from "../redaction";
import type { ExportOptions } from "./options";
import { selectMessages } from "./serialize";

export interface PreparedExport {
  doc: ChatDocument;
  messages: ChatMessage[];
  options: ExportOptions;
  redaction?: RedactionResult;
  protectedStrings?: ProtectedStrings;
}

/** Redaction depends only on the document and the rules, so callers can compute it once and reuse it while other options change. */
export function redactForExport(doc: ChatDocument, rules: RedactionRules | undefined): RedactionResult | undefined {
  return rules && rulesActive(rules) ? redactDocument(doc, rules) : undefined;
}

export function prepareFromRedaction(doc: ChatDocument, options: ExportOptions, redaction: RedactionResult | undefined): PreparedExport {
  const selected = selectMessages(doc, options);
  if (!redaction) return { doc, messages: selected, options };
  const byNewId = new Map(redaction.doc.messages.map((m) => [m.id, m]));
  const messages = selected
    .map((m) => byNewId.get(redaction.messageIdMap.get(m.id) ?? ""))
    .filter((m): m is ChatMessage => m !== undefined);
  return {
    doc: redaction.doc,
    messages,
    options: { ...options, selection: remapSelection(options.selection, redaction), anonymizeMediaNames: true },
    redaction,
    protectedStrings: redaction.protectedStrings,
  };
}

export function prepareExport(doc: ChatDocument, options: ExportOptions, rules?: RedactionRules): PreparedExport {
  return prepareFromRedaction(doc, options, redactForExport(doc, rules));
}

/** Entries referenced by a redacted document keep their original ids, so the same lookup map is used. */
export type EntryLookup = Map<string, ArchiveEntry>;
