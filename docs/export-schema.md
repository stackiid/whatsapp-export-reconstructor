# Export schema reference

## JSON (`schemaVersion` 2)

Top level: `schemaVersion`, `generator`, `export`, `conversation`, `messages`.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Integer. Identifies the layout of the file. Readers must reject versions they do not know. `core/domain` is the single migration entry point |
| `generator` | Application name, `processedLocally: true`, `exportedAt`, and a note that ids prefixed `p-`, `m-`, `a-`, `c-` are generated locally and are **not** WhatsApp identifiers |
| `export` | `title`, `header`, `recordCount`, `schemaNote` for this export |
| `conversation` | `id`, `title`, `kind`, `sourcePlatform`, `historyScope`, `dateConvention`, first/last timestamp, `participants`, `detection` (with evidence strings) and `importSummary` (counts, encoding, diagnostics, source path) |
| `messages[]` | `id`, `sequence`, `rawTimestamp` (written clock without boundary brackets, dash or directional controls), `dateState`, `marker`, `timestampIso` (wall clock, no timezone), `timestampPrecision`, `senderId`, `senderName`, `systemActor`, `type`, `body`, `isSystemEvent`, `sourceLines`, `diagnostics`, `attachments[]` |
| `attachments[]` | `id`, `filename`, `originalPath`, `mimeType`, `category`, `status` (matched, missing, ambiguous, unsupported), `statusReason`, `size` |

Provenance is `conversation.importSummary` and `conversation.detection`. Per-record
problems are in `messages[].diagnostics`. JSON is never filtered by media category.

### Changes in schema 2

- `historyScope` is `unknown` or `partial`. There is no automatic completeness claim. `sourcePlatform` is `unknown` until the owner selects `android`, `ios` or `web`. `detection.originConfirmed` records that choice.
- `dateState` is `automatic`, `confirmed`, `uncertain` or `invalid`. Only resolved records have a non-null `timestampIso`. A confirmed file convention can still have invalid individual dates. Timestamps have no inferred UTC offset.
- `marker` is `edited`, `deleted` or null. It reflects a visible marker only. `sourceLines` uses one-based inclusive ranges. `importSummary.skippedLines` counts the lines in unparsed blocks. `separatorLines` counts explained separators and `unresolvedDates` counts records without a usable date and time.
- Original source text and unparsed block contents stay outside the serialized document. Reopen the original export to review them. The JSON export is a normalized selection and does not replace the source file.
- The internal `migrateChatDocument` helper accepts normalized v1 documents, clears guessed origin and ambiguous calendar keys, and rejects unsupported versions. The app restores saved files by parsing the original bytes again. Prior marks without verifiable line ranges require owner review. Exported JSON is not an import format.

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
