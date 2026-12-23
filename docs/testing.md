# Testing

## Commands

Use the Node version in `.nvmrc` and npm 10.9.11. Run these from the extracted project directory.

```bash
npm ci
npm run check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=2
npm run test:e2e:subpath -- --workers=2
npm run build:pages
npm run verify:pages
npm run test:bench
```

`npm run check` runs strict type checking (app, tests and configs), lint, the ordinary Vitest suite, dependency notice verification, the production build and distribution inspection. The four opt-in performance cases run separately with `npm run test:bench`. On a POSIX shell, `BENCH_OUT=bench-results.json npm run test:bench` records a fresh run. Run the previous revision on the same device for comparison. The benchmarks generate up to 250,000 records and require substantial memory.

## Chat media checks

Run the focused browser tests with the following command.

```bash
npm run test:e2e -- --workers=2 -g "media bubbles|voice playback|video preview|Opus voice note"
```

The fixtures contain generated colour fields, a short VP8 video, a short Ogg Opus tone, a waveform from PCM samples and incomplete MP4 headers. The video test samples a decoded pixel and compares the download with the input bytes. A browser without VP8 support must still offer a download. The voice test seeks inside a four-second recording, switches rates in both players and checks cleanup when closing. Chromium also exercises playback, pause and audio signal display. Check a real phone separately for device-specific playback restrictions.

## Navigation measurements

After building, use `node scripts/measure-navigation.mjs browser-results.json` from the project root. The script uses a local production preview on port 4197 and Playwright Chromium. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an external executable. It switches the browser offline after load, checks result totals and visible jump targets, and records 20 samples of each repeated action. The import and JavaScript heap figures are single observations per size. Search timings include the 90 ms input delay. The browser measures cancellation feedback and the Node benchmark measures time until the counting promise resolves after abort.

## Test suites

The repository includes the following suites. The counts in older phase reports
are historical and must not be treated as current test totals. The current totals
are whatever the actual `npm test` run reports.

| File | Coverage |
| --- | --- |
| `tests/unit/core.test.ts` | Parsing, timestamps, archive safety, media association, search, serializers, PDF structure |
| `tests/unit/transcript.test.ts` | Synthetic export combinations, line coverage, date exclusions, scoped review and old mark recovery |
| `tests/unit/import-lifecycle.test.ts` | Direct TXT, companion isolation, cleanup, bounded reads, eight-stage cancellation, retry, saved copy identity, quota and removal failures |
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
| `tests/unit/phase4-media.test.ts` and `tests/e2e/attachments.spec.ts` | Attachment matching, corrections, resource cleanup and downloads |
| `tests/unit/phase5-navigation.test.ts` | Ordered counts, combined filters, cancellation, graphemes, scoped choices and calendar indexes |
| `tests/e2e/navigation-search.spec.ts` | 1,201 matches, 100,000 records, context return, resize, offline links, separate alignments and scoped JSON downloads |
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
| Association | 4 matched, 1 omitted and 0 missing in the group fixture. Duplicate paths, nested ZIPs and pending files have separate checks. |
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

Keep real archives outside the project. To model a newly observed format, write fictional lines from scratch using the same separators, direction markers and clock convention. Include a counterexample that should stay inside the body. Generate attachment bytes locally or use the synthetic media fixtures. Do not commit actual lines with names changed.

## Browser checks

Playwright builds and inspects production files before serving them locally. Root uses `dist/` and port 4173. The project-path suite uses `dist-subpath/` and port 4174. Close other servers on those ports first. Set `VITE_TEST_BASE_PATH` to a single repository name wrapped in slashes. The default is `/whatsapp-export-reconstructor/` from `release.json`. Leave the override unset for release testing. A different path tests a local preview without public metadata. In PowerShell, set `$env:VITE_TEST_BASE_PATH = "/whatsapp-export-reconstructor/"` and then run `npm run test:e2e:subpath`.

Use the managed Playwright browsers where available. If the Chromium download is unavailable, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` accepts an existing compatible executable. Record the actual version in the report. Device profiles simulate mobile layout and input on the test host.

- `tests/e2e/navigation.ts` checks the response and final origin and pathname. It resolves paths relative to the configured base.
- `import-flow.spec.ts` creates an outer group chat, a nested direct chat, genuine tiny JPEG and WebP files and structural audio/video samples. It checks import, date correction, search, gallery, downloaded contents, persistence, errors, cancellation, refresh, 404 recovery and assets. Phase 2 also exercises mixed drops, offline JPEG selection, cancelling and retrying a 35,000-record transcript, removing A or B, confirmed replacement and an empty reload after clearing. The WebKit restore cases use a temporary persistent profile because the ephemeral profile rejects IndexedDB File storage.
- `network-contract.spec.ts` takes the browser offline after the assets finish loading. The test checks the requests and exported CSV through the full local workflow. The local manifest may be requested during page load.
- `baseline.spec.ts` measures load, visible heading with Figtree ready and time from file selection to a visible first message plus the 1,000-record total. Run `npm run test:e2e -- --grep "measures initial" --workers=1 --repeat-each=3` for the timing sample. Use medians of the BASELINE rows. The test imposes no timing score.

Playwright retains traces of failures locally. Use synthetic data only. Keep traces, generated ZIPs and private archives out of the repository and review packages.

## Accessibility

Follow the [accessibility walkthrough](ACCESSIBILITY.md) and check these properties.

- semantic landmarks (`header`, `main`, `nav`, `aside`, `footer`), one `h1` per screen
- `role="status"` live region announcing the current import stage
- dialogs: `role="dialog"`, `aria-modal`, labelled, focus moved in, `Escape` closes, body scroll locked
- switches use `role="switch"` + `aria-checked`; toggles use `aria-pressed`; radio groups use `role="radiogroup"`
- visible `:focus-visible` ring using the brand colour at 2px with a 2px offset
- tap targets ≥ 44px (`--tap`), bottom tab bar 58px tall, safe-area insets applied
- `prefers-reduced-motion: reduce` collapses every animation and transition
- alt text on informative images, `aria-hidden` on decorative glyphs
- no colour-only signalling: every status carries a text label

Automated scans cover specific screens and viewports. Check actual zoom, contrast across themes and assistive technology on real devices before making accessibility claims.

## attachment checks

Run `npm test -- tests/unit/phase4-media.test.ts` for matching, source ownership, undo, export labels, schema migration, original bytes and preview lifetime. Run `npm run test:e2e -- attachments.spec.ts --workers=3` for candidate comparison, downloads, undo, repeated opens, a 320 px reader, voice playback teardown and the failed-video fallback.

Keep the root preview directory stable during browser runs. A separate `npm run build` or `npm run check` can replace the files under a running preview. Run those checks first or use another extraction.

## export checks

Use only synthetic input. Run the focused tests from the project directory.

```bash
npm test -- tests/unit/phase6-export.test.ts
npm run test:e2e -- export-review.spec.ts --workers=2
npm run build
node scripts/measure-export.mjs /tmp/phase-06-browser.json /tmp/phase-06-samples
BENCH_OUT=/tmp/phase-06-node.json npm run test:bench
```

The optional last argument to the browser measurement retains the PNG and Image PDF samples for local inspection. It starts a Vite preview on port 4219. A fresh Pixel 7 profile goes offline after loading. The script checks every downloaded TXT row and timestamp at three sizes, cancellation during HTML writing, all PNG page digests, an image PDF and the HTML boundary using four synthetic files. Timings include reading back the downloads. A heap snapshot excludes native buffers. Repeat on physical phones before setting practical device limits.

The browser suite reopens ZIPs with CRC checks, compares included files to independent Node SHA-256 values, checks a protected title blocks a download and verifies a previously hidden last page against the generated SVG. For print, use English, Urdu, Arabic, combined emoji, multiline text and a note spanning several pages. Compare both the rendered page and extracted text, confirm record numbers and the final marker, and check the final print dialog settings. The browser owns the printed file. See the [visual export limits](EXPORT_FORMATS.md#originals-and-limits).

## first import

Run `npm run check`, the root and subpath browser suites, then measure a quiet production build.

```sh
BENCH_OUT=../phase-07-node.json npm run test:bench
BENCH_OUT=../phase-07-browser.json node scripts/measure-import.mjs
```

The mobile test uses 360 × 640 for the picker and 320 × 740 for reflow. It checks an offline file selection, a multi-chat list with private previews, the active transcript’s date choices, invalid or empty files, a TXT one byte above the limit, keyboard focus, 200% root text size and reduced motion. The storage test uses a temporary persistent WebKit profile to exercise IndexedDB file storage. The interface check confirms the source download is absent from Home, the mobile menu and About.

The measurement script uses a 360 px Chromium viewport. It reports cold in-browser imports, the JS heap before, during and after clearing, and 20 stops during parsing. The first run uses a file selection and the others retry that same source. The script measures event-to-DOM and next animation frame separately. These timings exclude OS picker latency. Browser emulation cannot establish physical presentation, native file-picker behavior or assistive technology support. Repeat on mid-range hardware and test the actual export menus before release.

## phone reader

Run the following from the project directory with the project’s Node version and Playwright browsers installed.

```sh
npm run check
npm run test:e2e -- --workers=2 --grep 'phone styles|long press selects|photo swipe|library offers|voice playback'
npm run test:e2e:subpath -- --workers=2
npm run build:pages
npm run verify:pages -- --workers=2
node scripts/measure-navigation.mjs ../phase-08-browser.json
```

The phone tests use synthetic inputs and the production build. They check four widths, landscape, both themes, reduced motion, 200% root text, profile changes, the visible viewport above a simulated keyboard, clipboard contents, playback controls and synthetic pointer events. The browser measurement alternates between **Jump → First message** and **Latest**. Its timing includes opening the Jump sheet.

For the next device pass, open the same permission-cleared test transcript in the native app and the reader. Record the app version, OS version, day, logical screen width, text size and theme. Choose the same participant and final visible record. Compare labels, tails, captions and timestamp wrapping. Repeat in landscape with the real keyboard and with larger text. Do not add private transcripts or identifying screenshots to this repository.

## workspace

Start with the phone layout. Open three synthetic chats with two and three participants, one ZIP with an image and one link. In a wide window, filter by speaker or filename and check the four category buttons. A reading position alone must leave Marked empty. Save a message, switch chats, resize and return. Compare the first visible record and its pixel offset. Check the selected records and the gallery tab. In search, open filters and use browser Back to close the sheet, then follow a hit and return to the results. Check Forward, reload and the explicit restore option.

Run these from the repository root after installing dependencies and Playwright browsers. Use an idle machine for timing. Use the repository name planned for the release when testing a deployment.

```sh
npm run check
npm run test:e2e -- --grep workspace
npm run test:e2e:subpath -- --workers=2
npm run build:pages
npm run verify:pages
BENCH_OUT=phase-09-node.json npm run test:bench
BENCH_OUT=phase-09-browser.json node scripts/measure-import.mjs
node scripts/measure-navigation.mjs phase-09-navigation.json
node scripts/measure-gallery.mjs phase-09-gallery.json
node scripts/measure-export.mjs phase-09-export.json
```

The gallery benchmark builds 2,000 uniquely named copies of a small generated image. It checks the linked count, first decoded thumbnail, initial and expanded list size, scroll restoration and clearing. It does not simulate 2,000 high-resolution photographs.

Before public release, repeat the import-to-export journey with real touch input on Android Chrome and iPhone Safari. Repeat with TalkBack, VoiceOver and a desktop screen reader. Record the versions, device, theme and text size, focus order, chart table access, progress announcements and any missed content. Use only synthetic or permission-cleared test data. Compare zoom at 200% with a 320 px layout. Record browser zoom separately from enlarged root text. Run the full browser matrix on the actual release revision.

## release verification

- `tests/unit/release.test.ts` verifies HTTPS and repository matching, host and path rejection, separation of public metadata from generated transcripts, approval controls, and bounded checks for malformed MP4 boxes.
- `tests/e2e/release.spec.ts` checks the rendered version, public support link, canonical URL, social image, privacy and terms, notice file bytes and nested 404 recovery. The missing-path test uses the built 404 page as a synthetic HTTP 404 response.
- `tests/e2e/import-flow.spec.ts` returns to the reader with Back after offline import. The test waits for the chat route and rendered record count before one reload. The saved TXT must reopen without the loose JPEG.
- `tests/e2e/export-review.spec.ts` checks the downloaded HTML for accidental release tags. `attachments.spec.ts` checks both failure modes for video preview and compares the original download.
- `npm run build:pages` produces a strict public build. Compare it with `dist-subpath` following [Deployment](DEPLOYMENT.md). Keep root output stable until browser tests finish. Do not use a real conversation as a test fixture.

## Links and transitions

Run `npm test -- tests/unit/links.test.tsx` to check address boundaries and escaping. Run `npm run test:e2e:subpath -- experience.spec.ts` to exercise the interactive tour, FAQ, theme controls and the link click. The link test intercepts a fictional destination. It verifies no request before activation, one request on click and no opener or referrer at the destination.

For manual checks, slow the initial page response. The mark and progress track should appear while the rest arrives. In a long conversation, interrupt the latest-message scroll with a wheel or touch gesture. Open and quickly close Search and return to the selected result. Check keyboard focus and the reading position. With reduced motion selected, repeat these actions without animated travel.

## Large input and participant controls

- The reader-polish browser suite imports a long synthetic title with 78 senders. It checks name and date bounds, the active chat rail, Search, Settings, Home, accessible participant filtering, local labels and reduced screen heights.
- The reader-polish unit suite covers a virtual ZIP at the exact 2 GiB boundary and one byte over it, plus stored and compressed member checks. The release report also describes a separate file-backed browser run using a sparse ZIP.
- When checking the loader, delay delivery immediately before the module in the single-file build. The opening status must be visible before the module arrives and disappear at the first application render. Slow down the CPU, import a chat and return Home. The progress bar must clear when each route paints. Never add a fixed delay to the operation itself.
- For manual participant checks, import a synthetic group, scroll to the last member, then type part of a formatted number. Confirm the top match is visible above a phone keyboard. Select the participant, close the sheet and check that the correct messages align to the right.

## Screenshot and control regression

Run `npm run test:e2e -- chat-screenshot.spec.ts --workers=2`. Repeat with `test:e2e:subpath`. The tests select the phone and web presets, examine escaped SVG output, reopen PNG bytes through Sharp and inspect JPEG dimensions and the PDF MediaBox. They also check that the optional decoder is off initially and that turning off media suppresses generated previews. A separate case operates the actual partial-history checkbox and date-order radios by keyboard.

Check a tall image with a short caption and a single long multi-page message. Compare the preview with the first, middle and last pages. Verify that outgoing alignment survives a sharing copy and that non-Latin text and emoji remain legible with the fonts installed on the recipient device. Check label and stamp widths at 320 CSS pixels. Use [export rules](EXPORT_FORMATS.md) to distinguish an excluded file from a decoder fallback.

## Public launch regression checks

- `tests/e2e/launch.spec.ts` exercises pinned navigation, policy routes, titles, the public contact form, the spam trap, submission failure and draft recovery. All contact sends are intercepted. The consent test uses a controlled HTTPS origin and checks no cookies or referrer accompany the count.
- `npm run test:host` tests the daily counter with an in-memory store. It exercises invalid requests, storage failures and concurrent updates. It requires no hosting account.
- `tests/e2e/chat-screenshot.spec.ts` decodes the downloaded files, checks real dimensions and rules out a blank canvas. For a longer conversation, open the downloaded ZIP and verify every page, its manifest and the selected range. Use fictional chats.
- After a release build, check the final header policy, social image and subpath independently. Test actual inbox delivery and deployed hosting rules separately from mocked network checks.
