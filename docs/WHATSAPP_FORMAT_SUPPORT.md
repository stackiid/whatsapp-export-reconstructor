# WhatsApp export format support

Status: **verified against synthetic structural fixtures only.** No real user archive has been supplied for compatibility verification (see the compatibility report).

Parser version 2.0.0. This document records observed export-format behavior and current verification limits.

## Export instructions reviewed on 16 December 2026

The home guide follows the WhatsApp Help Center. Menu names, media choices and availability can vary by app version. The links below document the instructions. They are not loaded by the reader.

| Route | What to select | What to expect |
| --- | --- | --- |
| [Android](https://faq.whatsapp.com/1180414079177245/?cms_platform=android&locale=en_US) | Conversation menu → More → Export chat | Text alone or recent attachments shared with the transcript. Use the companion picker if saved separately. |
| [iPhone](https://faq.whatsapp.com/1180414079177245/?cms_platform=iphone&locale=en_US) | Conversation info → Export chat → Save to Files | ZIP with all, selected or no media when offered. View-once content is excluded. |
| [Web](https://faq.whatsapp.com/1180414079177245/?cms_platform=web) | Conversation menu → Export chat, if available | All messages or a chosen date range. Web omits attachments, disappearing messages and view-once content. Mark a range as partial history. |

Before launch, repeat each route on supported app versions with permission-cleared examples and record device, OS, app version, language, date order, filenames and attachment counts. A documentation review cannot establish client compatibility.

## Sample format documentation

Observed export shapes, taken from the publicly documented structure of WhatsApp's
"Export chat" ZIP, are listed in `docs/PARSER_SPECIFICATION.md` section 1
(six boundary patterns independent of origin) and reproduced as synthetic samples
in `tests/fixtures/samples.ts`. A ZIP holds one conversation text file plus optional
media files named `IMG-YYYYMMDD-WA####.ext`, `VID-…`, `PTT-…`, `STK-…`/`STI-…`,
`AUD-…`, `DOC-…`, or arbitrary names for documents. No sample here comes from a real
person's archive.

## Legal and terms-of-use review

Design review (not a legal opinion): the application reads only a file the user already
holds and chose to open. The import pipeline performs no account access, no network request, no login
automation, no scraping and no circumvention of any platform control.

**Maintainer sign-off is pending.** Maintainer confirmation of the WhatsApp terms-of-use review remains a release action. The release checklist blocks release on it.

## Deterministic detection

`scoreWhatsAppTextEntry` is a pure function of one archive entry (name, extension, kind, size,
depth, flags). `selectWhatsAppTextEntries` orders WhatsApp candidates by score, then by path, so the result
never depends on the order the archive listed its entries. Header sniffing
(`recognizeWhatsAppHeaders`) samples 50 candidate lines and continues until the first header if necessary. Tests:
`tests/unit/whatsapp-recognition.test.ts` (WhatsApp-specific ordering and unsafe-entry rejection).

## Parser specification

`docs/PARSER_SPECIFICATION.md`: boundary patterns, staged pipeline, sender guards,
system-event rules, timestamp resolution, attachment recognition.

## Normalization mapping

| Parsed record | `ChatDocument` schema v3 |
| --- | --- |
| header timestamp text | `rawTimestamp` (unchanged), `timestampIso` (wall clock, no timezone), `timestampPrecision` |
| sender token | `senderName`, `senderId` (local id), participant list |
| continuation lines | appended to `body` with their line breaks |
| group sentences | `isSystemEvent: true`, `type: "system"`, `systemActor` when one is named |
| attachment markers and bare file names | `attachments[]` with `category`, `status`, `statusReason`, `source` |
| line numbers | `sourceLineStart`, `sourceLineEnd` |

## Unsupported-field behavior

- A line that matches no boundary pattern and has no open record is counted in
  `skippedLines` with a diagnostic; it is never dropped silently.
- Unnamed omissions are `omitted`. Named files absent from the current source are `missing`. Multiple candidates remain `ambiguous`. A linked file can be `unsupported` for preview. A user can explicitly choose or undo a link.
- Explicit edit and deletion markers keep their wording. Reactions, quoted replies and polls are not represented as structure: they
  appear as ordinary text exactly as the export wrote them.
- Time zones are not recorded by the export and are never invented.

## Privacy review

Everything runs in the browser. Diagnostics and detection evidence may quote source
text, so redaction scrubs them (`core/redaction`). Local ids are derived from content
hashes and are replaced by sequence ids in redacted output. The in-app Privacy page
states the same limits to users.

## Security review

Archive limits, path-traversal rejection, signature checks and hostile-body handling are
covered by `tests/unit/core.test.ts`, `tests/unit/phase1.test.ts` and
`tests/unit/security.test.ts`. Imported text is never interpreted as markup.

## Unit fixtures

`tests/fixtures/samples.ts`: Android group (24h with seconds), iOS direct (12h,
two-digit year), Android dash format (no seconds), a hostile-body sample, and byte
generators for JPEG, MP4, WebP, Ogg/Opus and PDF signatures.

## Regression tests

`tests/unit/core.test.ts` (parser, detection, timestamps, associations, archive safety),
`tests/unit/phase2-core.test.ts` (sender attribution regression, highlight offsets) and
`tests/unit/security.test.ts` (seeded parser fuzzing). `tests/unit/transcript.test.ts` covers source-line ownership, date comparisons, scope, selected media and saved-data migration.

## Compatibility report

`docs/COMPATIBILITY.md`.
