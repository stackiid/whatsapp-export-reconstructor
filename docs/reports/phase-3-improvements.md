> Historical implementation report. This document predates the current audit-driven remediation. Its completion claims and test counts are not current verification evidence. Use the current source, `docs/testing.md`, and the latest remediation handoff for release decisions.

# Improvement Phase 3: documentation, adapters, hardening

## Delivered against the specification

| Requirement | Status |
| --- | --- |
| Documentation mode: numbered records, written and parsed timestamps, participants, types, attachment references, source reference, archive hash, processing timestamp, parser/schema versions, diagnostics, transformation history, file hashes, manifest | Done (`core/evidence`). Neutral wording enforced by a test. The manifest cannot hold its own hash; the screen shows it after export |
| Redaction: participant names, phone numbers, emails, selected messages, date ranges, attachments; before/after preview; irreversible; no hidden leakage | Done (`core/redaction`). Hash-derived ids replaced; every non-structural string scrubbed; generated output re-read and the download refused on a match |
| Adapter infrastructure: contract, registry, domain model, fixtures, checklist, compatibility matrix, only verified adapters listed, no placeholders | Done. Eleven-item review record enforced at registration; deterministic selection; WhatsApp is the only adapter |
| Security review | Done as a self-review with automated audits (`docs/reports/security-review.md`); no independent audit |
| Accessibility review | Computed contrast and structural scans done and fixed; **no screen-reader, keyboard-only or browser pass** |
| Performance work and measurements | Measured in Node; two defects fixed; **no browser measurements** |
| GitHub Pages verification | `verify-dist` script and tests, subpath e2e config, release checklist. **No production build was made here**, so subpath behavior, bundle size and runtime network behavior are unverified |

## Defects found and fixed in this phase

Quadratic regex on long lines (34 s for one 200 KB message); HTML behind a media extension
listed as media; XML-invalid characters breaking SVG; stored archive surviving removal;
`clearStored` hanging on abort; contrast failures (hint, success, warning, timestamps);
unnamed file input; slow redaction recomputed per keystroke.

## Verification (this environment)

The supplied `node_modules` has Windows-only native binaries and the sandbox has no network,
so Vite, Vitest, oxlint, the production build and Playwright could not run.

| Check | Result |
| --- | --- |
| `tsc --noEmit` on `src` | PASS, 0 errors |
| `tsc --noEmit` including all tests, helpers, perf and scripts | PASS, 0 errors |
| core 69, phase1 22, phase2-core 41, store-multi-archive 6, phase3-redaction-evidence 27, phase3-adapters 15, security 41, verify-dist 8, screens-smoke 6, phase2-ui 17, phase3-ui 4, accessibility 16 | PASS, 272/272 |
| `npm run lint`, `npm test` (Vitest), `npm run build`, `npm run verify:dist`, `npm run test:e2e`, `npm run test:e2e:subpath` | NOT RUN |

The 272 tests ran under tsx with a small Vitest-compatible shim, not under Vitest. The
IndexedDB tests use a hand-written in-memory double, not a real browser.

## Open items (also in `docs/release-checklist.md`)

- Maintainer sign-off on the WhatsApp terms-of-use review (`adaptersPendingLegalReview()` is non-empty).
- Real-browser runs: Playwright matrix, network-contract spec, keyboard and screen-reader pass.
- A real archive from a real device has never been parsed in this repository.
- No Content-Security-Policy on the application page (candidate and conditions in `deployment.md`).
- Dependency audit, privacy/terms placeholders, `robots.txt`/`sitemap.xml` placeholders.
- The export screen's generation flow (disclosure guard wiring) is covered through its core pieces,
  not by a click-through test.
