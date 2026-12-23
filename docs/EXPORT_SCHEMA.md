# Export schema reference

## JSON (`schemaVersion` 3)

Top level: `schemaVersion`, `generator`, `export`, `conversation`, `messages`.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Integer. Identifies the layout of the file. Readers must reject versions they do not know. `core/domain` is the single migration entry point |
| `generator` | Application name, `processedLocally: true`, `exportedAt`, and a note that ids prefixed `p-`, `m-`, `a-`, `c-` are generated locally and are **not** WhatsApp identifiers |
| `export` | `title`, `header`, `recordCount`, `firstSourceRecord`, `lastSourceRecord`, `schemaNote` for this export |
| `conversation` | `id`, `title`, `kind`, `sourcePlatform`, `historyScope`, `dateConvention`, first/last timestamp, `participants`, `detection` (with evidence strings) and `importSummary` (counts, encoding, diagnostics, source path) |
| `messages[]` | `id`, `sequence`, `rawTimestamp` (written clock without boundary brackets, dash or directional controls), `dateState`, `marker`, `timestampIso` (wall clock, no timezone), `timestampPrecision`, `senderId`, `senderName`, `systemActor`, `type`, `body`, `isSystemEvent`, `sourceLines`, `diagnostics`, `attachments[]` |
| `attachments[]` | `id`, `filename`, `source`, `linked`, `linkedFilename`, `linkMethod`, `preview`, `userLinked`, `originalPath`, `mimeType`, `category`, `status`, `statusReason`, `candidateEntryIds`, `size` |

Provenance is `conversation.importSummary` and `conversation.detection`. Per-record
problems are in `messages[].diagnostics`. JSON is never filtered by media category.

### Changes in schema 3

| Question | How to read the fields |
| --- | --- |
| What was written? | `filename` keeps the reference as written, or null for an omission. `source` is `explicit`, `inferred` or `omitted-marker`. |
| Which file was used? | `linked` is independent of playback. `linkedFilename` gives the selected file name. `originalPath` gives its logical path, or the selected basename for a device file. |
| Who chose it? | `linkMethod` can be `path`, `filename`, `manual`, `external` or null. `userLinked` is true for manual and external choices. |
| Is a preview possible? | `preview` is `on-demand`, `unsupported` or null. On-demand decoding can still fail. |
| Why is nothing displayed? | `omitted` means the export gave an omission marker. `missing` means a named file was absent. `ambiguous` means multiple eligible candidates remain. `unsupported` with a link retains the original file. A removed attachment in a redacted copy has no link and a removal reason. |

`attachmentsLinked` includes linked items without a preview. `attachmentsManual` counts user choices. `attachmentsOmitted` separates omissions from `attachmentsMissing`. `pendingCandidateCount` counts distinct unresolved files in that chat. Import summary counts describe the source chat even when an export is filtered or redacted.

The internal migration accepts normalized versions 1 and 2. It preserves known associations and identifies omission markers without guessing a replacement. Saved source files are reparsed. Session links are excluded from saved sources.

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
(`category:status` with a user label and chosen name where applicable, joined with ` | `), `source_line_start`, `source_line_end`.

Rules: UTF-8 with BOM, CRLF row terminators, fields containing `"`, `,`, CR or LF are
quoted and quotes doubled. Text columns (`timestamp_as_written`, `sender`, `body`,
`attachment_filenames`) are prefixed with `'` when they start with `=`, `+`, `-`, `@`,
tab or CR.

## ZIP `manifest.json` (`manifestVersion` 1)

`generatedAt`, `generator`, `conversation` (`localId`, `title`), `summary` (the export
summary lines), `files[]` (`path`, `sizeBytes`, `sha256`), `media[]` (`path`, `sizeBytes`,
`sha256`, `originalPath`), `mediaSkipped[]`, `note`.

`files` lists each payload once, including copied media. The manifest excludes itself. `references` maps a one-based source record and attachment number to a path or null. `omitted` lists the affected references with reasons. `omittedCount` counts references, so two messages can contribute two omissions for the same file. `history` lists processing steps. In redacted archives original media paths are withheld.

The documentation bundle uses `processing-manifest.json`, with `transformationHistory`, a source description, a selection, a redaction summary, file hashes and the same reference map. The sharing preset withholds the original archive hash. In filtered transcripts, observed dates and participant counts cover the selection. The source import totals retain their original scope.

Multi-chat ZIPs have separate `chat-001/`, `chat-002/` folders and a root manifest with `chats`, `files` and `omittedReferences`. Page ZIPs have a root manifest with `files`, `records`, `history`, `media` and `omittedCount`. The separate download report includes `output.path`, `output.sizeBytes` and `output.sha256` for the final file.

A SHA-256 value identifies exact bytes. It does not show who created a file or that its
content is authentic.

## Local ids and references

`c-…` conversations, `m-…` messages, `p-…` participants, `a-…` attachments are
deterministic local identifiers derived from archive content and position. A copied
message reference (`wxr-local:<c-id>/<m-id>`) is not a URL and not a WhatsApp id; it
identifies a record only inside this app for the same imported archive.

## Selection bounds and visual report

The JSON `export` object includes the first and last one-based source record numbers in the selected sequence, or null when empty. Filtered records may have gaps. Use `recordCount` and the actual `messages` array when counting. Older schema 3 documents can omit these additive fields.

For a file report, `format` identifies the writer. Each entry in `selections` supplies the selection mode, count and one-based boundaries. Visual exports also include a `visual` object. Paginated PNG and SVG archives repeat this description in their manifest.

| Field | Interpretation |
| --- | --- |
| `pages` | Number of rendered pages |
| `width` and `height` | Dimensions of one page at the requested scale |
| `unit` | `px` for PNG and image PDF, `viewBox` for SVG |
| `scale` | Logical-to-raster multiplier. SVG uses one logical coordinate space |
| `appearance` and `theme` | The layout and palette used for the export |

A video still or voice waveform is a derived graphic. Media counts identify original files or supported embedded images, so review the rendered pages for derived information as well. Filenames and checksums can themselves be sensitive.
