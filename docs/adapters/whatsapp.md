# WhatsApp adapter (`core/adapters/whatsapp`)

Status: **verified against structural fixtures only.** The adapter has not been
validated against a real user archive in this repository (see Compatibility report).

Version: 1.0.0. Registered as the only adapter. This file is the evidence record the
registry requires (`AdapterReview`); each section below matches one required item.

## Sample format documentation

Observed export shapes, taken from the publicly documented structure of WhatsApp's
"Export chat" ZIP, are listed in `docs/parser-specification.md` section 1
(six boundary patterns, Android and iOS families) and reproduced as synthetic samples
in `tests/fixtures/samples.ts`. A ZIP holds one conversation text file plus optional
media files named `IMG-YYYYMMDD-WA####.ext`, `VID-…`, `PTT-…`, `STK-…`/`STI-…`,
`AUD-…`, `DOC-…`, or arbitrary names for documents. No sample here comes from a real
person's archive.

## Legal and terms-of-use review

Design review (not a legal opinion): the adapter reads only a file the user already
holds and chose to open. It performs no account access, no network request, no login
automation, no scraping and no circumvention of any platform control.

**Maintainer sign-off is pending.** The registry records `reviewedOn: "pending"` and
`adaptersPendingLegalReview()` returns `["whatsapp"]` until a maintainer confirms the
terms-of-use review. The release checklist blocks release on it.

## Deterministic detection

`scoreTextEntry` is a pure function of one archive entry (name, extension, kind, size,
depth, flags). `selectAdapter` orders candidates by score, then by path, so the result
never depends on the order the archive listed its entries. Header sniffing
(`sampleRecognition`) inspects at most 50 candidate lines. Tests:
`tests/unit/phase3-adapters.test.ts` (order independence, tie-break, unsafe entries).

## Parser specification

`docs/parser-specification.md`: boundary patterns, staged pipeline, sender guards,
system-event rules, timestamp resolution, attachment recognition.

## Normalization mapping

| Parsed record | `ChatDocument` schema v1 |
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
- An attachment whose file is absent is `missing`; two candidates are `ambiguous`;
  an unrecognized type is `unsupported`. Nothing is substituted or guessed.
- Reactions, edits, quoted replies and polls are not represented as structure: they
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
`tests/unit/security.test.ts` (seeded parser fuzzing).

## Compatibility report

`docs/compatibility.md`.
