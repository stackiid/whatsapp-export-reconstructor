> Historical audit or measurement record. These observations predate the current remediation and are not proof of current behavior. Re-run the documented checks before using this report for release decisions.

# Security review (improvement Phase 3)

Scope: the browser application as shipped from this repository. Method: reading the code,
automated static audits, behavioral tests and a fuzzing pass. This is a review by the
author of the changes, not an independent audit or penetration test.

## Surface and what was checked

| Area | Result |
| --- | --- |
| Unsafe DOM APIs (`innerHTML`, `eval`, `document.write`, `new Function`, string timers) | None in `src`; enforced by `tests/unit/security.test.ts` |
| Network APIs (`fetch`, XHR, WebSocket, beacon, SSE, workers, service workers) | None in `src` (static audit). **Runtime confirmation not performed**; see `tests/e2e/network-contract.spec.ts` |
| Remote URLs in source and `index.html` | None except XML namespace identifiers |
| Hidden storage (`localStorage`, `sessionStorage`, cookies, Cache API) | None; IndexedDB only through `core/storage.ts` after opt-in |
| Embedded foreign content (`<iframe>`, `<embed>`, `<object>`) | None |
| New browsing contexts | No `window.open`; any `target="_blank"` link must carry `noopener` (test) |
| Imported text in exports | HTML and SVG escape text; tests assert no event-handler attribute or unexpected tag results from hostile bodies, senders, titles, headers and file names |
| Exported HTML | Carries its own CSP (`default-src 'none'`, `data:` images/media only) and `no-referrer`; contains no script |
| SVG validity | XML-invalid control characters and unpaired surrogates are removed at the serialization boundary. **Found:** one such character used to make the whole SVG unreadable. Fixed |
| File names | `safeDownloadName` removes separators, controls, bidi overrides, reserved Windows names, trailing dots; used for ZIP media; download names derive from letters/digits only |
| CSV | Formula-leading cells neutralized |
| Archive structure | Path traversal (absolute, drive, backslash), entry-count, depth, total-size, per-file and ratio limits tested. **Found and fixed:** HTML/script bytes behind a media extension were listed as media; they are now flagged, typed unknown, and never rendered |
| Parser resilience | **Found and fixed:** quadratic backtracking on long lines (see `performance.md`). 400 seeded random inputs plus malformed timestamps, lone surrogates and control characters: no throw, consistent record numbering |
| Object URLs | Revoked per entry and for all; counts verified |
| Storage deletion | **Found and fixed:** removing the last archive while persistence was on left the stored copy (it would reappear next visit); `clearStored` could hang if a transaction aborted |
| Redaction | Ids that embed a hash of the original text are replaced; deep scrub of every non-structural string; output re-scanned before download. See limits below |

## Redaction limits (stated in the interface too)

Redaction removes what the user selects and what the patterns find. It does not detect
nicknames, misspellings, addresses, names inside images or media bytes, or a person identified
by context. The leak scan checks only the exact values and patterns selected; a value the
rules never knew about is not found. Redacted output keeps timestamps and message order unless
the user removes text by date range, and metadata such as record counts remains.

## Not verified

- No Content-Security-Policy is applied to the application page. The build inlines its script,
  so a useful policy needs `'unsafe-inline'` for scripts, and enabling an untested policy risked
  breaking the production build, which could not be built or run here. A candidate policy and
  the check to run are in `docs/deployment.md`.
- No dependency vulnerability audit was possible offline (`npm audit` not run).
- Real-browser behavior (clipboard, IndexedDB quotas, download handling) is untested.
- No review of the Vite plugin chain or of third-party package contents.
