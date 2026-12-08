# Adapter contract

A platform adapter owns everything that is specific to one export format. Generic code
(pipeline, search, analytics, export, redaction, UI) talks only to `PlatformAdapter`
(`src/core/adapters/contracts.ts`).

## Interface

| Member | Purpose |
| --- | --- |
| `id`, `label`, `version` | Stable machine id, display name, semantic version of the parsing rules. |
| `status` | `"verified"` or `"experimental"`. Only verified adapters may be described as supported. |
| `scoreTextEntry(entry)` | Pure ranking of one archive entry as a conversation file. `score <= 0` means "not mine". |
| `sampleRecognition(text)` | Cheap structural check on decoded text. |
| `parse(input)` | Parse decoded text into platform-neutral records for `ChatDocument` schema v1. |
| `review` | The eleven evidence items below. |

`selectAdapter` picks the highest-scoring candidate; ties go to the earlier path, so the
result never depends on the order the archive lists its files.

## The eleven required items (`AdapterReview`)

Registration (`registerAdapter`) is refused unless every item has a repository path and a
one-line summary. The legal item also needs `reviewedBy` and a `reviewedOn` date; a
`"verified"` adapter cannot register with that date still `"pending"`.

1. Sample format documentation
2. Legal and terms-of-use review
3. Deterministic detection
4. Parser specification
5. Normalization mapping to the domain model
6. Unsupported-field behavior
7. Privacy review
8. Security review
9. Unit fixtures
10. Regression tests
11. Compatibility report

## Rules

- Do not register an adapter for a format nobody has inspected and tested. There are no
  placeholder adapters in this repository, and none is advertised in the interface.
- An adapter must not depend on another adapter, and nothing outside `core/adapters`
  may import an adapter implementation (a test enforces this for `src/screens` and
  `src/components`).
- Adding a platform = one folder under `core/adapters/` plus one registration line.
- No adapter may read anything but the user-supplied file, make a network request,
  automate a login, scrape, or circumvent a platform control.

## Current state

`whatsapp` is the only adapter. Its evidence record is `docs/adapters/whatsapp.md`. Its
terms-of-use sign-off is **pending maintainer confirmation**
(`adaptersPendingLegalReview()` returns `["whatsapp"]`).
