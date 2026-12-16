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
| System events in other languages | Unverified | no non-English fixtures |
| Right-to-left and non-Latin names and text | Partially tested | Unicode folding tests; no full RTL export fixture |
| Media matching by `IMG/VID/PTT/STK/AUD/DOC` names | Tested (synthetic fixture) | `core.test.ts`, `phase1.test.ts` |
| Nested ZIPs | Tested (depth limit) | `core.test.ts` |
| Multiple conversations in one archive | Tested | `core.test.ts` |
| Encodings: UTF-8, UTF-8 BOM, UTF-16, windows-1252 | Partially tested | decoder tests |
| **A real archive exported from a real device** | **Unverified** | no real archive has been parsed in this repository |

## Other platforms

| Platform | Status |
| --- | --- |
| Other messaging services | **Out of scope.** WhatsApp is the only supported messaging service. No multi-platform abstraction or future-platform adapter mechanism is provided. |

## Browsers

| Browser | Status |
| --- | --- |
| Desktop Chromium, Firefox and WebKit | Phase 1 production flows tested locally. See [test scope and versions](reports/phase-01-baseline.md). |
| Pixel 7 and iPhone 13 profiles | Emulated in Chromium and WebKit. Physical phones and native Safari remain unverified. |
| Project subpath | Local Chromium production preview. Live Pages verification is pending. |
| Web Crypto (`crypto.subtle`) | Required for SHA-256; the app reports a reason and continues when it is absent (non-secure context). |
| IndexedDB | Optional; used only if the user opts in. |

## Archive size and hashing

- Default archive size limit: 64 MiB.
- Default per-entry uncompressed limit: 64 MiB.
- Default total uncompressed limit: 256 MiB.
- Default conversation text limit: 32 MiB.
- Whole-buffer SHA-256 hashing limit: 64 MiB. Files above this hashing limit are not hash-deduplicated. The default archive limit currently aligns with the hashing limit.
- These are conservative application limits, not a claim that every browser or mobile device can safely process an archive at the boundary. Browser memory and large-archive responsiveness remain **unverified** until real-device Playwright/manual measurements are recorded. Users who raise limits in Settings accept additional browser memory risk.
