> Historical implementation report. This document predates the current audit-driven remediation. Its completion claims and test counts are not current verification evidence. Use the current source, `docs/testing.md`, and the latest remediation handoff for release decisions.

# Phase report — delivery state, verification and known issues

## Delivery summary

The brief requires six gated phases with a ZIP at each gate. This delivery
implements **Phase 1 through Phase 4 scope**, the executable parts of
**Phase 5**, and the documentation and static-host assets of **Phase 6**, as a
single working application, because the phases share one codebase and the
product is only useful when the UI exists around the engine.

The gate discipline was kept in the ordering of the work and in what is claimed:

| Phase | Scope | State |
| --- | --- | --- |
| 1 — Archive intelligence, inspection, parser spec | Delivered | Complete, with one blocking data gap (below) |
| 2 — Core reconstruction engine | Delivered | Complete; 69 tests pass; core is React-free |
| 3 — Mobile-first UI and full application | Delivered | Complete: landing, import, review, library, conversation, search, gallery, export, settings, legal, 404 |
| 4 — Export engine, security, performance, fixes | Delivered | SVG/PNG/PDF/HTML/JSON/TXT/ZIP implemented; security checks implemented and unit-tested; profiling on real data **not** done |
| 5 — Automated testing, E2E, accessibility, regression | Partial | Unit + integration suites run and pass. Playwright spec written, **not executed**. Accessibility implemented, **not audited with tooling** |
| 6 — Docs, open-source readiness, deployment | Delivered (docs) | README, architecture, parser spec, inspection report, export formats, deployment, testing, LICENSE, CHANGELOG, robots, sitemap, manifest, 404, social preview. Deployment to a live host **not** performed |

## Blocking data gap

`Chats.zip` was not present in the build environment (verified by filesystem
search; see `docs/reports/archive-inspection-report.md` §0). Therefore:

- **Not verified:** any claim about the supplied real corpus — its 8 chats,
  media mix, ~110 MB size, nesting, or per-chat parsing results.
- **Not claimed:** "tested against real user exports".
- **What was done instead:** the parser, detector, decoder, association engine,
  archive guards and serializers were validated against structural sample
  fixtures, labelled as such, containing no real person's data. The in-app
  Import review screen reproduces the whole inspection report from any archive
  the user imports, which is the intended path to closing this gap.

## What was verified

Automated (`npm test`, 69 tests, all passing):

- signature detection for JPEG, MP4, WEBP, Ogg/Opus, PDF, ZIP, SVG-as-active-content
- decoding for UTF-8 BOM, UTF-16LE, windows-1252 fallback with lossy reporting
- all six boundary patterns; continuation lines never treated as headers
- sender split with punctuation, and bodies containing `12:30`
- Android group sample: 9 records, 3 participants, 2 system events, 1 multiline,
  source order and line ranges preserved, deterministic ids, title derivation
- iOS direct sample: platform, 12-hour meridiem conversion, `<attached:>`,
  omitted markers, message-level events keeping their sender
- manual platform override recorded as evidence
- timestamp resolution: ISO output, impossible-date swap with diagnostic,
  two-digit year pivot, unparsable input left unparsed
- attachment extraction for every documented marker, including sticker
  classification and caption preservation
- archive inspection on a generated ZIP: inventory, nested archive at depth 1,
  verified signatures, unsafe path rejection, entry-count limit, nesting limit,
  size limit, cancellation
- association: 4 matched / 1 missing / 0 ambiguous, unreferenced files listed
- search: phrase, case/accent folding, filename search, participant / type /
  media-state filters, highlight ranges, day buckets
- export: range selection, TXT order and status legend, JSON schema v1 and
  source line ranges, HTML escaping of `<img onerror>`, `<script>` and
  `<svg onload>`
- PDF writer: header, trailer, `%%EOF`, `startxref` pointing at `xref`, every
  xref offset pointing at a real object, multi-page `/Kids` and `/Count`

Manual/static checks:

- `npm run typecheck` (strict TypeScript) — clean
- `npm run build` — clean; output is a single `dist/index.html`
  (~749 KB, ~299 KB gzipped) with all three font files inlined as base64, so
  the deployed page makes **no** runtime request beyond its own document
- `grep` for `fetch(`/`XMLHttpRequest`/`navigator.sendBeacon` in `src/` — none
- `grep` for `dangerouslySetInnerHTML` — none
- `grep` for gradient functions in `src/` — none (the ambient background is a
  tiled SVG pattern)

## What was not verified

| Item | Why | How to close it |
| --- | --- | --- |
| Real `Chats.zip` parsing | archive absent | import it, copy Import review numbers into the inspection report |
| Playwright E2E run | browsers not installed in this environment | `npm i -D @playwright/test && npx playwright install --with-deps chromium && npm run test:e2e` |
| Accessibility audit (axe, screen reader) | no browser/AT available | run `npx playwright test` with the a11y spec, plus manual VoiceOver/TalkBack pass |
| Lighthouse / Core Web Vitals | no browser available | run against the deployed URL; record real numbers, do not estimate |
| Cross-browser codec behaviour (Opus, AMR, HEIC) | needs real media files | play the supplied voice notes in Chrome, Firefox, Safari, mobile Safari |
| Memory behaviour on a ~110 MB archive | needs the real archive | import it on a mid-range phone, watch Settings → Resources held |
| Live deployment (Pages/Vercel/Netlify) | no host credentials | follow `docs/deployment.md` |
| Performance numbers | nothing was measured on representative data | no threshold is promised anywhere in the UI or docs until measured |

## Known issues

1. **PDF text is raster.** Pages are rendered from the SVG layout to JPEG and
   embedded with `DCTDecode`, so text is not selectable or searchable in the
   PDF. Vector text is available through SVG export. Writing a real text layer
   needs a font-embedding PDF writer; this is documented in the export screen
   result text and in `docs/export-formats.md`.
2. **No Web Worker.** Explained in `docs/architecture.md`; the build inlines
   everything into one HTML file and a worker script cannot be inlined by
   `vite-plugin-singlefile`. Heavy stages yield between units of work instead.
   A very large export could still block the main thread for a moment per page.
3. **SVG export fonts.** An SVG viewed outside the app cannot load the
   self-hosted fonts, so it falls back to Helvetica/Arial. Measurement happens
   with the app font at 96% width to keep the fallback from overflowing.
4. **HTML export skips large media.** Data-URI embedding is capped at 12 MB per
   file to keep the document openable; skipped files are reported in the result
   summary and in the document footer. The ZIP bundle has no such cap.
5. **Duplicate basenames with equal size** resolve to the first occurrence with
   a diagnostic rather than being flagged ambiguous. Differing sizes are flagged.
6. **`plain-24h` boundary pattern** (no dash, no brackets) is accepted as a
   generic fallback. It is the most likely source of a false positive on a line
   that merely starts with a date, so any record matched only by it carries the
   low-confidence platform evidence with it.
7. **IndexedDB stores the whole archive file**, not a compacted form. Quota
   failures are caught and surfaced, but a very large archive may simply not fit.
8. **`package.json` scripts** could not be edited by hand in this environment;
   they were added through `npm pkg set`, so `npm test`, `npm run lint`,
   `npm run typecheck` and `npm run test:e2e` exist. `test:e2e` will fail until
   Playwright and its browsers are installed.

## Next phase

1. Import the real `Chats.zip`, fill in §2 of the inspection report, and add any
   new boundary or system-event phrasing to the rule table with a fixture.
2. Install Playwright and run `tests/e2e/import-flow.spec.ts`.
3. Run axe and a manual screen-reader pass; fix findings.
4. Measure Lighthouse and import timings on a mid-range phone; record real
   numbers in `docs/reports/`.
5. Deploy to GitHub Pages, then Vercel and Netlify; verify asset paths under a
   subpath and replace the `REPLACE-WITH-PRODUCTION-DOMAIN` placeholders in
   `robots.txt`, `sitemap.xml` and `index.html`.
6. Have the maintainer review the flagged placeholders in LICENSE, the privacy
   policy and the terms before public release.

## Deliverable

`whatsapp-reconstructor-phase-1-4.zip` at the project root contains the full
source, lockfile, configuration, tests and documentation. It excludes
`node_modules`, `dist`, caches and any private chat data (none exists in this
repository).
