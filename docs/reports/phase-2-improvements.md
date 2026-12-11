> Historical implementation report. This document predates the current audit-driven remediation. Its completion claims and test counts are not current verification evidence. Use the current source, `docs/testing.md`, and the latest remediation handoff for release decisions.

# Improvement Phase 2: workspace, search, analytics, export

## Delivered against the specification

| Requirement | Status |
| --- | --- |
| Library: multiple conversations, archive grouping, title/participants, platform, import date, message and media counts, health indicator, last opened, sort, filter, remove archive, clear session, optional IndexedDB, storage usage | Done. Last opened is stored in memory and persists only with the persistence opt-in |
| Reader: sender identity controls, bookmark/favorite/pin, copy message, copy local reference, jump to date/first/latest, persistent reading position (opt-in), search highlighting, type and attachment indicators, system events, empty states, responsive layout | Done in code. Responsive behavior is by layout rules and was not checked in a browser |
| Search: Unicode-aware, case-insensitive, phrases, participant/date/type/attachment-state filters, across and within conversations, count, context, highlighting, jump to source, opt-in history with clear | Done. Regular-expression search intentionally not added (no worker or timeout to contain backtracking) |
| Analytics: overview, participants, time, media, group; explicit caveats; table alternative for every chart; deterministic | Done |
| Export: retained formats plus CSV; entire/range/participants/search results/selected; media categories; include/exclude attachments and system events; custom title and header; page numbers; summary; ZIP manifest | Done. DOCX not offered; PDF remains rasterized and says so |
| Large exports fail gracefully | Raster formats refuse above 30,000 records with guidance and a disabled button; other formats are streamed through string building and have no hard cap |

## Defects found and fixed while testing

1. Search highlight ranges were offsets into the *folded* text applied to the
   *original* text. Messages starting with invisible direction marks (U+200E, very
   common in WhatsApp exports), accented letters or ligatures highlighted the wrong
   characters. Ranges are now computed on the original text; per-attachment filename
   ranges replace a single misapplied range list.
2. Ordinary messages from a named sender whose first line ended like a group event
   ("Bob: I think she left", "Bob: I added Carol", "Bob: he made Dan admin") were
   classified as system events with the sender discarded. Fixed and covered by
   regression tests. All 69 pre-existing core tests still pass.

## Verification (this environment)

The supplied `node_modules` contains Windows-only native binaries and the sandbox
has no network, so Vite, Vitest, oxlint, the production build and Playwright could
not run.

| Check | Result |
| --- | --- |
| `tsc --noEmit` on `src` | PASS, 0 errors |
| `tsc --noEmit` on `src`, `tests/unit`, `tests/fixtures` | PASS, 0 errors |
| core (69), phase1 (22), phase2-core (41), store-multi-archive (6), screens-smoke (6), phase2-ui (17) | PASS, 161/161 |
| `npm run lint` (oxlint) | NOT RUN |
| `npm test` (Vitest) | NOT RUN |
| `npm run build` | NOT RUN |
| `npm run test:e2e` | NOT RUN |

The 161 tests ran under tsx with a small vitest-compatible `describe/it/expect`
shim, not under Vitest. I reviewed `tests/e2e/import-flow.spec.ts` selectors by
reading against the changed UI and renamed one new button to avoid a text
collision with `getByText(/1 result/)`, but no browser run confirmed it.

## Known limits and open items

- Needs a real run: lint, Vitest, build, Playwright, mobile layout, clipboard,
  IndexedDB persistence of marks and reading position, resume banner.
- Reading position is tracked by scroll position of rendered rows, so it records
  the first visible rendered message, not a pixel offset.
- Marks are keyed by deterministic message ids, so they re-attach if the same
  archive is imported again, and are pruned when their archive is removed.
- Analytics hour and weekday buckets follow the written clock; exports carry no
  timezone.
- A multi-archive session is memory-only; IndexedDB persistence stores one archive.
- No e2e coverage yet for the new screens.
