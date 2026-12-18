/**
 * Platform-independent domain model.
 *
 * `ChatDocument` (schema v3) is the normalized conversation shape consumed by
 * search, analytics, export and the UI. These aliases give generic code a
 * platform-neutral vocabulary without changing the stored/exported schema, so
 * existing exports and stored archives stay valid.
 */

export type {
  ChatAttachment as Attachment,
  ChatDocument as Conversation,
  ChatMessage as Message,
  ChatParticipant as Participant,
  ImportSummary,
  ArchiveInventory,
  ArchiveEntry,
} from "../types";
export { SCHEMA_VERSION } from "../types";

import { attachmentCounts } from "../associate";
import { SCHEMA_VERSION, type ChatDocument } from "../types";

export class UnsupportedSchemaError extends Error {
  constructor(public readonly found: unknown) {
    super(`Unsupported conversation schema version: ${String(found)} (this build reads up to ${SCHEMA_VERSION}).`);
  }
}

/** Saved sources are reparsed from the original file. For a legacy normalized
 * document without that file, do not trust guessed dates or invent missing lines. */
export function migrateChatDocument(input: { schemaVersion?: unknown }): ChatDocument {
  if (input.schemaVersion === SCHEMA_VERSION) return input as ChatDocument;
  if (input.schemaVersion !== 1 && input.schemaVersion !== 2) throw new UnsupportedSchemaError(input.schemaVersion);
  const old = input as ChatDocument;
  if (!old.detection || !old.importSummary || !Array.isArray(old.messages)) throw new Error("Incomplete legacy conversation");
  // The source bytes are unavailable for normalized imports. Retain known
  // associations and distinguish omitted markers without inferring new links.
  const records = old.messages.map((m) => ({
    ...m,
    attachments: m.attachments.map((a) => {
      if (a.source === "omitted-marker" && !a.entryId) return { ...a, status: "omitted" as const };
      if (!a.entryId) return { ...a };
      const preview = a.status === "unsupported" ? ("unsupported" as const) : ("on-demand" as const);
      return { ...a, preview };
    }),
  }));
  const counts = attachmentCounts(records);
  const used = new Set(records.flatMap((m) => m.attachments.map((a) => a.entryId)));
  const pending = new Set(records.flatMap((m) => m.attachments.flatMap((a) => a.candidateEntryIds ?? [])));
  const summary = {
    ...old.importSummary,
    attachmentsLinked: counts.linked,
    attachmentsManual: 0,
    attachmentsMissing: counts.missing,
    attachmentsOmitted: counts.omitted,
    pendingCandidateCount: [...pending].filter((id) => !used.has(id)).length,
  };
  if (input.schemaVersion === 2) return { ...old, schemaVersion: SCHEMA_VERSION, messages: records, importSummary: summary };
  const uncertain = old.detection.dateOrderAmbiguous;
  const messages = records.map((m): ChatDocument["messages"][number] => ({
    ...m,
    dateState: uncertain ? "uncertain" : m.timestampIso ? "automatic" : "invalid",
    ...(uncertain ? { timestampIso: undefined, timestampMs: undefined } : {}),
  }));
  return {
    ...old,
    schemaVersion: SCHEMA_VERSION,
    messages,
    historyScope: "unknown",
    sourcePlatform: "unknown",
    detection: {
      ...old.detection,
      platform: "unknown",
      platformConfidence: "low",
      originConfirmed: false,
      platformEvidence: ["Legacy device guess removed. Reopen the original source for review."],
      dateOrder: uncertain ? "unknown" : old.detection.dateOrder,
      dateState: uncertain ? "uncertain" : "automatic",
    },
    dateConvention: uncertain ? "unknown" : old.dateConvention,
    firstTimestampIso: uncertain ? undefined : old.firstTimestampIso,
    lastTimestampIso: uncertain ? undefined : old.lastTimestampIso,
    importSummary: {
      ...summary,
      unresolvedDates: messages.filter((m) => !m.timestampIso).length,
      separatorLines: 0,
      diagnostics: [...old.importSummary.diagnostics, "Legacy document. Original unparsed lines require reopening the source."],
    },
  };
}
