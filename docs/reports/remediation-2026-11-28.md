# Audit-driven remediation handoff, 2026-11-28

## Overall status

**Not release-ready.** Repository-side remediation has been implemented, but the execution environment could not install the locked dependencies because DNS access to the npm registry failed. Consequently, the official typecheck, lint, unit tests, production build, distribution verification, and Playwright suites could not be completed. This report does not mark those checks as passed.

## Implemented changes

### Product scope and assets

- Removed the generic messaging-platform adapter registry and its platform-neutral contracts. WhatsApp recognition and parsing now live in `src/core/whatsapp.ts`.
- Android and iOS remain export-origin variants within the WhatsApp parser.
- Removed missing font `@font-face` references. The interface, SVG, and HTML exports use local system font stacks.
- Updated product and technical documentation to remove claims that the missing fonts are bundled.

### Archive identity and state

- Archive IDs use the full SHA-256 digest when available. A unique session fallback is used when hashing is unavailable.
- Added an explicit archive-ID-to-source-File map. Removal no longer identifies source files by filename and size.
- Added archive-scoped inventory and timing maps, active archive selection, and separately calculated aggregate totals.
- Re-parse overrides now use the composite archive ID and source path. Re-parsing preserves each archive's identity and applies only that archive's overrides.
- Removing an archive clears its override keys and archive-specific state.
- Added archive IDs to IndexedDB records. The single-record persistence model now removes only the matching archive, preserves a different persisted archive, reports failed deletion, and exposes an explicit stored-archive deletion action.
- Clearing a session while IndexedDB persistence is enabled clears persisted data. A failed deletion is surfaced rather than reported as success.
- The review screen distinguishes the selected archive's inventory and timings from session-wide aggregate totals.

### Hashing and media association

- Reduced whole-buffer SHA-256 hashing to 64 MiB. The default ZIP size limit is 64 MiB, per-entry uncompressed limit 64 MiB, total uncompressed limit 256 MiB, and text-file limit 32 MiB.
- Files above the hashing limit do not receive hash-based duplicate detection. Raising the archive limit in Settings does not raise the hash limit.
- Hashing accepts an AbortSignal and checks cancellation before and after the buffer read.
- Duplicate media basenames remain ambiguous when multiple archive entries match. Equal file sizes do not establish identity. A unique exact path can disambiguate a candidate.
- Ambiguity reasons and candidate entry IDs are preserved in JSON and evidence output. TXT, CSV, HTML, SVG, and the health diagnostics disclose ambiguous status.

### Exports, privacy, and deployment

- Renamed provenance metadata from generic `adapter` to `parser`, identifying the WhatsApp parser explicitly.
- Kept PDF explicitly image-based and non-selectable. DOCX remains intentionally unsupported.
- Added a GitHub Pages Actions workflow using the official Pages artifact upload/deploy actions.
- Vite now accepts `VITE_BASE_PATH` and derives the project subpath in GitHub Actions. The workflow runs root and subpath browser suites before creating the final project-subpath artifact.
- Updated documentation and historical report labels. The README and privacy policy do not claim that a zero-network runtime audit has passed.

## Regression coverage added or updated

- Same filename and byte size with different archive contents, stable identity and targeted removal.
- Archive-specific inventory and timings, aggregate totals, and selected-archive switching.
- Persist A, append B, remove A, and verify A does not restore.
- Persist A, append B, remove B, and verify A remains persisted.
- IndexedDB delete failure and truthful persisted identity.
- Clear-all and reload behavior.
- Re-import after removal without stale override reuse.
- Same internal chat path in two archives with different date-order overrides and re-parse.
- Equal-size duplicate media basenames remain ambiguous, with exact-path disambiguation.
- Hash cancellation and generic text files that do not identify as WhatsApp exports.

These tests were added to the repository but were not executed in this environment.

## Verification evidence

| Check | Result | Evidence / blocker |
| --- | --- | --- |
| Repository structure and configuration inspection | Completed | Source, package files, Vite, tests, deployment and documentation inspected |
| TypeScript syntax parse | Passed | 69 TypeScript/TSX files parsed with zero syntax diagnostics using the globally available TypeScript transpile API. This is not a typecheck. |
| Workflow YAML parse | Passed | `.github/workflows/deploy.yml` parsed with Python YAML. |
| Static source scan for network APIs and unsafe DOM execution | No matches | No `fetch`, XHR, WebSocket, sendBeacon, EventSource, service-worker registration, Worker, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function` matches in `src/`. This is not runtime browser evidence. |
| Missing font references | Removed | No `@font-face` declarations or references to the removed Bricolage/IBM Plex font assets remain in active source/docs. |
| `npm ci` | Blocked | npm registry requests failed with `EAI_AGAIN registry.npmjs.org`. |
| `npm ci --offline` | Blocked | `ENOTCACHED`, the Zustand tarball was not in the local npm cache. |
| `npm run typecheck` | Not completed | Required dependencies and `@types/node` are unavailable. Global `tsc` also reports missing React and project module types. |
| `npm run lint` | Not completed | Oxlint is not installed because dependency installation did not complete. |
| `npm test` | Not completed | Vitest is not installed because dependency installation did not complete. |
| `npm run build` | Not completed | Vite is not installed because dependency installation did not complete. |
| `npm run verify:dist -- dist` | Not completed | No production `dist/` exists because the build could not run. |
| `npm audit --offline --audit-level=low` | Cached result only | Reported zero vulnerabilities using the local cache. |
| `npm audit --audit-level=low` | Blocked | npm audit endpoint failed with `EAI_AGAIN registry.npmjs.org`. The offline result is not a substitute for a fresh registry audit. |
| Playwright and real-browser network audit | Not run | Requires installed project dependencies, browser binaries, and a production build. |
| Browser performance, keyboard, screen reader, and real-device checks | Not run | No browser test run or real WhatsApp archive/device was available. |

## Remaining release blockers

1. Run `npm ci` in a network-enabled environment using the committed lockfile.
2. Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run verify:dist -- dist`.
3. Run `npm audit --audit-level=low` against the live npm advisory service and review its findings.
4. Run root and project-subpath Playwright suites. Verify network requests while importing, searching, redacting, and exporting.
5. Measure 64 MiB archives on desktop and mobile browsers. The configured limits are conservative defaults, not measured cross-device guarantees.
6. Complete keyboard-only and screen-reader checks, including dialogs, progress announcements, and large archive cancellation.
7. Validate synthetic format assumptions against privacy-sanitized Android and iOS WhatsApp exports from real supported app versions.
8. Enable GitHub Pages with GitHub Actions as the deployment source, run the workflow, and open the actual Pages URL. The repository does not provide a verified production URL.
9. Complete maintainer review of WhatsApp trademark and terms language. The current documentation does not imply affiliation or endorsement.
10. Replace deployment-domain placeholders only after the real repository/site URL is confirmed.

## Release recommendation

Do not release this ZIP as a verified production build yet. It contains the repository-side remediation and regression tests, but the official verification sequence and real-browser evidence remain outstanding. Release only after the blockers above are resolved and the final checks pass.
