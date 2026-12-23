# Compatibility matrix

Vocabulary used across the documentation:

| Label | Meaning |
| --- | --- |
| **Implemented** | The code exists. |
| **Tested** | Covered by an automated test that has been run and passed. |
| **Partially tested** | Some behavior is covered, or covered only by synthetic fixtures. |
| **Planned** | Not built. |
| **Unsupported** | Deliberately not offered. |
| **Unverified** | Implemented but never run in the environment that matters (a real browser or a production build). |

## Evidence for this release

| Coverage | Status |
| --- | --- |
| Device-verified chat exports | None recorded for this candidate. Use the [private comparison procedure](PRIVATE_COMPARISON.md) with permission. |
| Fixture-only formats | Android and iPhone TXT patterns, nested ZIP, named media, companion files and partial Web exports. See the [support record](WHATSAPP_FORMAT_SUPPORT.md) for scope and uncertainty. |
| Unsupported inputs | Encrypted databases, backups, other messaging services, deleted messages and any media omitted from the supplied files. |
| Media playback | Decoding depends on the browser and codec. A malformed MP4 can fall back to the unmodified download. |
| Visual accuracy | The reader reconstructs only evidence in the supplied export. It cannot establish the original app layout, all metadata, or message authenticity. |

## WhatsApp export formats inspected

| Variant | Status | Evidence |
| --- | --- | --- |
| Android, `[DD/MM/YYYY, HH:MM:SS] Name: text` | Tested (synthetic fixture) | `core.test.ts` |
| Android, `[DD/MM/YYYY, HH:MM]` | Tested (synthetic fixture) | `core.test.ts` |
| Android older dash format `DD/MM/YYYY, HH:MM - Name: text` | Tested (synthetic fixture) | `core.test.ts` |
| iOS, `[D/M/YY, H:MM:SS AM/PM] Name: text` | Tested (synthetic fixture) | `core.test.ts` |
| iOS dash 12-hour variant | Partially tested | pattern defined, limited fixtures |
| Date separators `.` and `-` | Partially tested | pattern defined, limited fixtures |
| Direct and group conversations | Tested (synthetic fixture) | `core.test.ts` |
| System and group events (English wording) | Partially tested | rule table covers common English sentences |
| System events in other languages | Unverified | unknown notice wording remains plain text |
| Right-to-left and non-Latin names and text | Partially tested | mixed Urdu, Arabic and English synthetic fixture |
| Media matching by `IMG/VID/PTT/STK/AUD/DOC` names | Tested (synthetic fixture) | `core.test.ts`, `phase1.test.ts` |
| Direct TXT, renamed TXT, mixed ZIP and TXT | Tested on synthetic fixtures | `import-lifecycle.test.ts` and `import-flow.spec.ts` |
| Companion media | Tested on generated images | Re-select files after reopening a saved TXT |
| Nested ZIPs | Tested (depth limit) | `core.test.ts` |
| Multiple conversations in one archive | Tested | `core.test.ts` |
| Encodings: UTF-8, UTF-8 BOM, UTF-16, windows-1252 | Partially tested | decoder tests |
| iPhone direct and group, selected media | Synthetic only | Included reference plus an omitted marker |
| Web text-only date-range ZIP | Synthetic only | Owner-confirmed partial coverage and restore |
| Ambiguous dates and source-line ownership | Synthetic only | `transcript.test.ts` and `import-flow.spec.ts` |
| **A real archive exported from a real device** | **Unverified** | no real archive has been parsed in this repository |

## Other platforms

| Platform | Status |
| --- | --- |
| Other messaging services | **Out of scope.** WhatsApp is the only supported messaging service. No multi-platform abstraction or future-platform adapter mechanism is provided. |

## Browsers

| Browser | Status |
| --- | --- |
| Desktop Chromium, Firefox and WebKit | The [browser test matrix](TESTING.md) covers production builds. Codec and print support vary by host. |
| Pixel 7 and iPhone 13 profiles | Emulated in Chromium and WebKit. Physical phones and native Safari remain unverified. |
| Project subpath | Local Chromium production preview at `/whatsapp-export-reconstructor/`. Live Pages verification is pending. |
| Web Crypto (`crypto.subtle`) | Used for source duplicate detection. Download checksums use a bundled incremental SHA-256 implementation. |
| IndexedDB | Optional; used only if the user opts in. |

## Archive size and hashing

- Default ZIP limit is 2 GiB. ZIPs above 64 MiB use file slices and require ordinary single-disk ZIP32, a directory up to 32 MiB and stored or DEFLATE entries. DEFLATE needs raw decompression streams. A direct TXT has a separate 32 MiB limit. The per-file and total limits also apply to loose companions.
- The inventory allows up to 20,000 files and nesting depth 3. The compression ratio check remains 200 to 1 for entries above 1 MiB.
- Default per-entry uncompressed limit: 64 MiB.
- Default total uncompressed limit is 4 GiB. Nested ZIP buffers have a separate combined 256 MiB limit.
- Default conversation text limit: 32 MiB.
- Whole-buffer SHA-256 hashing limit: 64 MiB. Files above this hashing limit are not hash-deduplicated.
- These are conservative application limits, not a claim that every browser or mobile device can safely process an archive at the boundary. Browser memory and large-archive responsiveness remain **unverified** until real-device Playwright/manual measurements are recorded. Users who raise limits in Settings accept additional browser memory risk.
