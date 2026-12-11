> Historical implementation report. This document predates the current audit-driven remediation. Its completion claims and test counts are not current verification evidence. Use the current source, `docs/testing.md`, and the latest remediation handoff for release decisions.

# Improvement Phase 1: foundation and archive intelligence

## Scope delivered

| Item | Where |
| --- | --- |
| Multi-archive import, append, remove | `src/store.ts`, `src/screens/Landing.tsx`, `ImportFlow.tsx` |
| Archive-scoped ids and resource registry | `core/archive.ts`, `core/resources.ts`, `core/parser.ts` |
| SHA-256 + duplicate-archive skip | `core/integrity.ts`, `store.ts`, `core/pipeline.ts` |
| Probable duplicate files (size + CRC-32) | `core/archive.ts#findDuplicateContent` |
| Archive Health Report (JSON/TXT, incl. failures) | `core/health.ts`, `ArchivePanel` |
| Platform adapter contract and registry | `core/adapters/*` |
| Domain aliases and schema migration entry point | `core/domain/index.ts` |

## Verification (this environment)

The supplied `node_modules` was installed on Windows. Native Linux binaries for
Rollup, esbuild, lightningcss, Tailwind oxide and oxlint are not present and the
sandbox has no network, so Vite, Vitest, oxlint, the production build and
Playwright could not run here.

| Check | Result |
| --- | --- |
| `tsc --noEmit` (src) | PASS, 0 errors |
| `tsc --noEmit` including `tests/unit` and fixtures | PASS, 0 errors |
| `core.test.ts` (existing) | PASS 69/69 |
| `phase1.test.ts` (new) | PASS 22/22 |
| `store-multi-archive.test.ts` (new) | PASS 6/6 |
| `screens-smoke.test.tsx` (existing + 1 new) | PASS 6/6 |
| `npm run lint` (oxlint) | NOT RUN: binary unavailable |
| `npm test` (vitest) | NOT RUN: see below |
| `npm run build` | NOT RUN: Rollup/lightningcss/Tailwind binaries unavailable |
| `npm run test:e2e` | NOT RUN: needs the build |

The unit suites above were executed with a small vitest-compatible runner
(`describe`/`it`/`expect` shim under tsx), not with Vitest itself. Matcher
coverage was limited to what these files use. Re-run `npm run lint`, `npm test`,
`npm run build` and `npm run test:e2e` on a machine with a normal install before
treating Phase 1 as closed.

## Known limits

- IndexedDB persistence stores a single archive; multi-archive sessions are memory-only.
- Manual platform/date overrides are keyed by the conversation file path, so two
  archives with the same chat file path share one override.
- File-level duplicate detection is probable (CRC-32), not cryptographic.
- Health report file rows are capped at 2000; the count omitted is recorded.
- No e2e coverage for the multi-file picker yet (needs a browser run).
