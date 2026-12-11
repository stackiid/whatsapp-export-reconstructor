# Testing

## Commands

```bash
npm test             # vitest run — core engine unit + integration
npm run typecheck    # tsc --noEmit, strict
npm run lint         # oxlint over src and tests
npm run test:e2e     # playwright (requires browser install, see below)
```

If these scripts are missing (for example after a fresh clone from a fork that
reverted `package.json`), the equivalents are:

```bash
npx vitest run
npx tsc --noEmit
npx oxlint src tests --config oxlint.json
npx playwright test tests/e2e
```

## Test suites

The repository includes the following suites. The counts in older phase reports
are historical and must not be treated as current test totals. The current totals
are whatever the actual `npm test` run reports.

| File | Coverage |
| --- | --- |
| `tests/unit/core.test.ts` | Parsing, timestamps, archive safety, media association, search, serializers, PDF structure |
| `tests/unit/phase1.test.ts` | SHA-256, archive identity, limits, cancellation, schema migration, health report |
| `tests/unit/store-multi-archive.test.ts` | Batch import, duplicates, failures, per-archive state, stable file identity, persistence removal |
| `tests/unit/phase2-core.test.ts` | Search, marks, library, analytics, CSV, ZIP manifest |
| `tests/unit/phase2-ui.test.tsx` | Analytics, library controls, reader, search scope, export and storage UI |
| `tests/unit/phase3-redaction-evidence.test.ts` | Redaction, leak scanning, evidence bundles and hashes |
| `tests/unit/whatsapp-recognition.test.ts` | WhatsApp-only filename recognition, deterministic selection and unsafe-entry rejection |
| `tests/unit/security.test.ts` | Hostile content, ZIP structures, parser resilience, object URLs and IndexedDB |
| `tests/unit/accessibility.test.tsx` | Contrast, stylesheet rules and screen markup checks |
| `tests/unit/phase3-ui.test.tsx` | Redaction and documentation controls |
| `tests/unit/verify-dist.test.ts` | Distribution verifier behavior |
| `tests/perf/benchmark.test.ts` | Opt-in synthetic performance measurements |

## What the suite covers

`tests/unit/core.test.ts` covers the following groups (the executed test count is reported by Vitest):

| Group | Coverage |
| --- | --- |
| Signatures | JPEG, MP4, WEBP, Ogg/Opus, PDF, ZIP, SVG flagged as active content, sticker naming |
| Decoding | UTF-8 BOM, UTF-16LE, windows-1252 fallback with lossy reporting, Unicode folding |
| Tokenizer | all six boundary patterns, continuation lines, sender split guards |
| Detection | Android vs iOS, clock, day-first vs month-first, ambiguity flag, unknown platform |
| Timestamps | ISO output, meridiem edges (12 AM/PM), impossible-date swap with diagnostic, two-digit year pivot, unparsable input |
| Attachments | `<attached:>`, `(file attached)`, bare filename, every `… omitted` wording, caption preservation |
| Parser (Android group) | record count, order, line ranges, multiline body, participants and counts, group event with actor, body containing `12:30`, raw timestamp preserved, deterministic ids, title derivation, per-record types |
| Parser (iOS direct) | platform, participants, kind, `<attached:>`, omitted markers, message-level event keeping its sender, manual override recorded as evidence |
| Parser (dash format) | older Android variant, deleted-message event |
| Unparsed content | headerless preamble kept with its line range and a diagnostic |
| Archive | non-ZIP rejection, inventory, nested archive depth, verified signatures, unsafe path rejection and exclusion, entry limit, nesting limit, size limit, cancellation, `isUnsafePath`, `mimeMatchesExtension`, `formatBytes` |
| Association | 4 matched / 1 missing / 0 ambiguous on a generated ZIP, unreferenced files listed |
| Search | index size, quoted phrase, case/accent folding, filename search on and off, participant/type/media-state filters, AND semantics, highlight ranges, day buckets |
| Export | range selection incl. date range, TXT order and status markers, JSON schema and line ranges, HTML escaping of `<img onerror>`, `<script>` and `<svg onload>` |
| PDF | `%PDF-1.4` header, `%%EOF`, `startxref` → `xref`, every xref offset points at a real object, multi-page `/Count` and `/Kids` |

Integration is covered in the same suite by running the real modules together:
generated ZIP → `inspectArchive` → `parseConversation` → `buildChatDocument` →
`associateMedia` → `buildIndex` → `searchIndex` → serializers → PDF writer.

## Fixtures

`tests/fixtures/samples.ts` holds **structural samples** of the documented
WhatsApp export line shapes plus byte-level media stubs (magic bytes + filler).
They are synthetic and contain no real person's data. The file header states
this explicitly. Synthetic fixtures do not establish compatibility with every
WhatsApp version, language or device release.

When a real archive becomes available, derive fixtures from it by:

1. copying one or two representative **lines** (not whole chats),
2. replacing names with neutral ones and phone numbers with reserved ranges,
3. keeping the structural characteristics intact (separator style, clock,
   marker wording, invisible marks, multiline shape),
4. storing them in `tests/fixtures/` and labelling them
   `derived from real export, redacted`,
5. never committing media bytes from a real conversation —
   `tests/fixtures/private/` is git-ignored for that purpose.

## Browser-only code

`core/export/svg.ts`, `core/export/raster.ts` and `core/resources.ts` need a
DOM (canvas measurement, `URL.createObjectURL`, `FileReader`, `Image`). They are
therefore exercised through the Playwright spec and manually, not in the Node
suite. Everything they consume is already covered by the Node tests.

## E2E

`tests/e2e/import-flow.spec.ts` is written but **has not been executed** in this
environment (Playwright browsers are not installed). To run it:

```bash
npm i -D @playwright/test
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
```

The spec builds its own ZIP fixture at runtime from the same structural samples
and walks: open → import → inspection stages → detection review → override the
date convention → re-parse → open a direct chat → open a group chat → search →
jump to result → open a matched image → export workspace → generate JSON/TXT →
clear session → verify the cleared state. Error paths covered: non-ZIP file,
archive with no text file, cancellation.

## Accessibility

Implemented, not yet audited with tooling:

- semantic landmarks (`header`, `main`, `nav`, `aside`, `footer`), one `h1` per screen
- `role="status"` live region announcing the current import stage
- dialogs: `role="dialog"`, `aria-modal`, labelled, focus moved in, `Escape` closes, body scroll locked
- switches use `role="switch"` + `aria-checked`; toggles use `aria-pressed`; radio groups use `role="radiogroup"`
- visible `:focus-visible` ring using the brand colour at 2px with a 2px offset
- tap targets ≥ 44px (`--tap`), bottom tab bar 58px tall, safe-area insets applied
- `prefers-reduced-motion: reduce` collapses every animation and transition
- alt text on informative images, `aria-hidden` on decorative glyphs
- no colour-only signalling: every status carries a text label

Remaining work: an axe-core run, a screen-reader pass on iOS/Android, and a
contrast audit of the dark chat surface. Results must be recorded as measured
numbers, not estimates.
