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

## Export formats read (WhatsApp adapter)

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
| Instagram, Discord, Telegram, Signal, Messenger and others | **Unsupported.** No adapter exists. No sample export has been inspected and none is promised. See `docs/adapter-contract.md` for what an adapter must supply before it can be registered. |

## Browsers

| Browser | Status |
| --- | --- |
| Chromium, Firefox, WebKit (desktop), Chrome and Safari on mobile | **Unverified.** A Playwright matrix is configured (`playwright.config.ts`) but has not been run. Nothing below is a measured compatibility finding. |
| Web Crypto (`crypto.subtle`) | Required for SHA-256; the app reports a reason and continues when it is absent (non-secure context). |
| IndexedDB | Optional; used only if the user opts in. |

## Archive size

No maximum supported archive size is promised. Measured behavior of the parsing,
search and export code in Node is recorded in `docs/reports/performance.md`; browser
memory behavior for large archives is **unverified**.
