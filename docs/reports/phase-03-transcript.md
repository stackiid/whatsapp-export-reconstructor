# WhatsApp Export Reconstructor · Phase 3

**15 December 2026 · Transcript reconstruction · Ready for owner review**

A reader can open a transcript immediately in source order, trace each message to the original lines and check uncertain dates without committing to a guess. The test data is synthetic. Real export comparisons and public launch remain pending.

## What changed

- **Check the source.** Open the actions on a message or system notice and expand **Original text**. The reader shows the source file, inclusive one-based line range, decoded text and diagnostics. Import review now contains complete unparsed blocks and explanations for separators. The raw lines stay in memory outside the serialized document and redacted copies.
- **Compare dates.** The review for `03/04/2025` shows **3 April 2025** and **4 March 2025**. Automatic, uncertain, owner-confirmed and invalid dates have distinct states. Unresolved records remain readable and searchable by text. Calendar totals, date searches and date-range exports exclude them. Date-based redaction also leaves them unchanged, so check those records before sharing.
- **Keep the written clock.** Clock precision, optional seconds, multiline captions, blank lines, explicit edit and deletion markers, phone-number senders, punctuation and mixed Urdu, Arabic and English have regression tests. Unknown notice wording stays available. The parser adds no time zone.
- **Describe only what is known.** The file name, clock and device used to view a chat do not establish where it came from. Choose Android, iOS or Web if known. Mark a selected date range or a known gap as **partial history**. Leaving the box clear means coverage is unknown.
- **Correct one transcript.** Apply changes to a single archive and entry. A correction rebuilds that transcript and its search index. If record boundaries change unexpectedly, the reader reports the affected lines and keeps the previous document and marks.

## Saved data and exports

Parser 2.0.0 writes JSON schema 2. The original file remains the basis for restoring a saved chat. Applied review settings persist with the saved source. Earlier reader marks with missing or changed source ranges are held for review. Only matching local identifiers can be restored. Check the preview before choosing, since unmatched marks cannot be reassigned. The internal v1 migration removes legacy origin guesses and clears unresolved calendar keys.

A saved TXT still reopens without loose files. A saved ZIP contains the original packaged media. Browser storage is optional, unencrypted by the app and subject to browser limits.

## Verification

| Check | Result |
| --- | --- |
| TypeScript, dependency notices, production build | Passed on Linux x64 with Node 22.24.0 and npm 10.9.11 |
| Lint | 0 errors and 116 advisory warnings, up from 110 in Phase 2 |
| Unit and integration suite | 337 passed, including 37 new cases. All 4 opt-in benchmarks passed separately. |
| Root production preview | 165 passed across desktop Chromium, Firefox, WebKit and emulated Pixel 7 and iPhone 13 |
| Project preview at `/WhatsApp-Export-Reconstructor/` | 33 passed in desktop Chromium |
| Additional source coverage run | 50,000 records, 42 unparsed blocks and 1 final separator. All 71,559 decoded lines accounted for exactly once. |
| Local comparison sheet | 11 blank cases. Width, count difference, progress and no remote requests checked in Chromium at 320 and 1090 px. Print output retained notes. |
| Release mode | Still blocks the placeholder addresses in `robots.txt` and `sitemap.xml`. No deployment occurred. |

Tests include identical entry names across archives, untouched sibling indexes, delayed date evidence, malformed clocks, byte-order marks, private source separation, saved history scope and mark recovery. The narrow browser test inspected lines 3–5 and applied a date choice at 320 px. WebKit storage checks used a temporary standard profile. Chromium used an external executable.

### Measurements

In one Node run, parsing 1,000, 10,000, 100,000 and 250,000 records took 33, 142, 1,177 and 2,894 ms. Importing the 250,000-record ZIP took 3,218 ms. The largest process memory sample across the suite was about 1,159 MiB. Retained source text adds memory cost. See `docs/reports/phase-03-node.json` for the samples.

The 1,000-record browser import took 386 ms in the Pixel 7 profile and 723 ms in the iPhone 13 profile during a concurrent run. These single samples cannot predict real phone performance.

## Files and reproduction

The main changes are in `src/core/`, especially `calendar.ts`, `review.ts`, the decoder, tokenizer, detector, parser, pipeline, domain migration, storage and export metadata. `src/store.ts`, `src/components/TranscriptReview.tsx` and the review, reader, search and export screens connect the changes. See `tests/unit/transcript.test.ts`, `tests/e2e/import-flow.spec.ts`, the updated parser specification and the schema reference.

```sh
npm ci
npm run check
npm run test:bench
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=3
VITE_TEST_BASE_PATH=/WhatsApp-Export-Reconstructor/ npm run test:e2e:subpath -- --workers=1
```

## Remaining verification

The blank private comparison sheet covers Android and iPhone direct and group chats with and without media, selected iPhone media and a separate Web date-range ZIP. All real-device rows remain pending. Pasted timestamp-like lines, unfamiliar regional formats and damaged encodings can still require manual inspection. Line coverage alone cannot guarantee correct message boundaries.

**Phase 4 awaits approval.** Its scope is attachment matching within each nested chat, manual linking and undo, preview support, original-byte downloads and reliable per-chat and archive-wide counts.
