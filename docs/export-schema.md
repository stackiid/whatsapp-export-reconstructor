# Export schema reference

## JSON (`schemaVersion` 1)

Top level: `schemaVersion`, `generator`, `export`, `conversation`, `messages`.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Integer. Identifies the layout of the file. Readers must reject versions they do not know. `core/domain` is the single migration entry point |
| `generator` | Application name, `processedLocally: true`, `exportedAt`, and a note that ids prefixed `p-`, `m-`, `a-`, `c-` are generated locally and are **not** WhatsApp identifiers |
| `export` | `title`, `header`, `recordCount`, `schemaNote` for this export |
| `conversation` | `id`, `title`, `kind`, `sourcePlatform`, `dateConvention`, first/last timestamp, `participants`, `detection` (with evidence strings) and `importSummary` (counts, encoding, diagnostics, source path) |
| `messages[]` | `id`, `sequence`, `rawTimestamp` (exactly as written), `timestampIso` (wall clock, no timezone), `timestampPrecision`, `senderId`, `senderName`, `systemActor`, `type`, `body`, `isSystemEvent`, `sourceLines`, `diagnostics`, `attachments[]` |
| `attachments[]` | `id`, `filename`, `originalPath`, `mimeType`, `category`, `status` (matched, missing, ambiguous, unsupported), `statusReason`, `size` |

Provenance is `conversation.importSummary` and `conversation.detection`. Per-record
problems are in `messages[].diagnostics`. JSON is never filtered by media category.

## CSV columns (fixed order)

`conversation_local_id`, `message_local_id`, `sequence` (1-based), `timestamp_as_written`,
`timestamp_wallclock_iso`, `sender`, `message_type`, `is_system_event`, `body`,
`attachment_count`, `attachment_filenames` (joined with ` | `), `attachment_statuses`
(`category:status`, joined with ` | `), `source_line_start`, `source_line_end`.

Rules: UTF-8 with BOM, CRLF row terminators, fields containing `"`, `,`, CR or LF are
quoted and quotes doubled. Text columns (`timestamp_as_written`, `sender`, `body`,
`attachment_filenames`) are prefixed with `'` when they start with `=`, `+`, `-`, `@`,
tab or CR.

## ZIP `manifest.json` (`manifestVersion` 1)

`generatedAt`, `generator`, `conversation` (`localId`, `title`), `summary` (the export
summary lines), `files[]` (`path`, `sizeBytes`, `sha256`), `media[]` (`path`, `sizeBytes`,
`sha256`, `originalPath`), `mediaSkipped[]`, `note`.

A SHA-256 value identifies exact bytes. It does not show who created a file or that its
content is authentic.

## Local ids and references

`c-…` conversations, `m-…` messages, `p-…` participants, `a-…` attachments are
deterministic local identifiers derived from archive content and position. A copied
message reference (`wxr-local:<c-id>/<m-id>`) is not a URL and not a WhatsApp id; it
identifies a record only inside this app for the same imported archive.
