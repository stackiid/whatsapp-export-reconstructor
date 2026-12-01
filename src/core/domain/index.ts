/**
 * Platform-independent domain model.
 *
 * `ChatDocument` (schema v1) is the normalized conversation shape consumed by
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

import { SCHEMA_VERSION, type ChatDocument } from "../types";

export class UnsupportedSchemaError extends Error {
  constructor(public readonly found: unknown) {
    super(`Unsupported conversation schema version: ${String(found)} (this build reads up to ${SCHEMA_VERSION}).`);
  }
}

/**
 * Explicit migration entry point. v1 is the current and only version, so the
 * only accepted input is v1 and it is returned unchanged. Future versions add
 * a `case` that upgrades one step at a time. Unknown or newer versions throw
 * instead of being silently interpreted.
 */
export function migrateChatDocument(input: { schemaVersion?: unknown }): ChatDocument {
  const version = input.schemaVersion;
  switch (version) {
    case 1:
      return input as ChatDocument;
    default:
      throw new UnsupportedSchemaError(version);
  }
}
