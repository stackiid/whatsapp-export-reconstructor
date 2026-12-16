# WhatsApp Export Reconstructor · Phase 1

**14 December 2026 · Baseline for review · No public deployment**

The project builds from a fresh extraction. The production reader imported a synthetic ZIP, displayed its conversations and exported readable files at both the domain root and a simulated GitHub Pages project path. Phase 1 keeps the existing design. The one visible control change removes a floating desktop shortcut that overlapped **Export conversation**. **Settings → Clear session** still asks for confirmation.

## What changed since the supplied project

| Check | Supplied source | Phase 1 |
| --- | --- | --- |
| Locked installation | November recorded a network failure. The supplied lock installed here. | Clean `npm ci` installed 155 packages |
| TypeScript | 2 errors in archive identity and initial storage state | 0 errors, with tests and build configs included |
| Oxlint | 13 errors, 104 warnings | 0 errors, 104 warnings. Current rules pass. |
| Ordinary Vitest run | 271 passed, 6 failed, 4 skipped | 278 passed, 0 failed, 4 skipped |
| Production build | Passed, 825,411-byte HTML | Passed, 822,286-byte HTML, 265,250 bytes gzipped |
| Distribution check | 2 errors and 3 warnings | 0 errors and 2 deployment warnings at each path |
| Browser path coverage | Root-relative links could escape the configured project | Exact path, refresh, unknown hash, fallback page and local assets checked |

The 104 lint warnings include sequential awaits, array sorting and event handler style. They remain visible. Resolve them with behavior-specific tests, especially where changing task order could affect memory or archive processing.

## Verification record

| Final suite | Passed | Failed | Skipped | Blocked |
| --- | ---: | ---: | ---: | ---: |
| Vitest, normal run | 278 | 0 | 4 | 0 |
| Opt-in benchmark cases, run separately | 4 | 0 | 0 | 0 |
| Playwright at `/`, 25 scenarios × 5 profiles | 125 | 0 | 0 | 0 |
| Playwright at `/WhatsApp-Export-Reconstructor/`, desktop Chromium | 25 | 0 | 0 | 0 |

The four routine skips are the same four benchmarks that passed separately. Repeated timing runs are excluded from these totals. The clean extraction passed installation, typecheck, lint, notice verification, production build and distribution inspection. Both workflow files parsed locally. No hosted workflow was dispatched.

**Three evidence gaps remain blocked.** An owner-approved real export, a physical Android phone and a physical iPhone were unavailable. Hardware timings and real archive fidelity are unknown. Live Pages checks, a fresh dependency review, assistive technology testing and release sign-off remain pending.

**Environment.** Linux x64. The original diagnostic run used Node 24.24.0 and npm 11.21.3. Phase 1 follows the supplied workflow’s Node 22 line with Node 22.24.0 and npm 10.9.11. Vite 7.3.2, Vitest 4.1.12 and Playwright 1.65.0. Chromium 158.0.8127.0, Firefox 159.0 and WebKit 27.2. The managed Chromium download returned HTTP 403, so the run used an external Chromium executable from `@sparticuz/chromium@158.0.1`. Normal installs use Playwright’s browser by default.

## Regression review

| Area | Evidence and remaining scope |
| --- | --- |
| WhatsApp recognition | **Passed on fixtures.** Generic meeting notes return a no-conversation error. Failed imports leave the resource registry unchanged. Tests cover bracketed and dash-style dates and multiline text. Real export variants remain unverified. |
| Archive ownership | **Passed.** Same-name, same-size inputs keep separate identities. Tests cover duplicate detection, selected inventory, aggregate totals and different date overrides for identical internal paths. The parser now carries the archive ID into the document. |
| Local storage | **Passed in tested profiles.** Saving is opt-in and limited to one archive. Automated tests cover matching deletion, retaining another saved archive, reporting write failures, reload and restore. WebKit’s ephemeral context rejected IndexedDB File writes. Restore was tested with a temporary standard WebKit profile. Private browsing can prevent saving. |
| Hashing and cancellation | **Passed on fixtures.** Tests cover the 64 MiB hash ceiling, unavailable hashing, cancellation and clearing state. Browser cancellation uses 120 generated transcripts. Limits and full cleanup on low-memory phones still need measurement. |
| Media association | **Partial.** Equal-size duplicate basenames remain ambiguous. A unique exact path can resolve them. JPEG decoding, gallery opening and JSON match counts passed. The archive-wide unused-file calculation can still misclassify media used by another chat. Address in Phase 4. |
| Reading and search | **Passed for small cases.** Group and direct chats, attribution, multiline search, participant filters, missing-media filters and navigation work in the tested flows. The initial 80-message window and 400-result search cap remain Phase 5 work. |
| Exports and redaction | **Partial.** Tests reopen TXT, JSON, redacted CSV and ZIP, check four manifest media entries and inspect the PDF signature. Unit tests cover parser provenance, ambiguity and documentation bundles. PDF remains image-based. DOCX is unsupported. Full visual and redaction review belongs to Phase 6. |
| Local processing | **Passed for the exercised journey.** After the document and optional manifest loaded, an offline browser imported, searched, opened statistics, previewed redaction and downloaded CSV. No unexpected HTTP requests were observed. A separate check found no cookies after import. |
| Fonts, icons and build | **Passed.** Figtree Variable loaded locally. Font Awesome Free attribution and generated notices match the locked inventory. The updated React icon wrapper removes the old prop-types URL. HTML and SVG exports use system fonts. Assets and manifests resolve under both paths. |
| GitHub Pages | **Local checks passed.** Pushes and pull requests validate only. A separate manual workflow on main requires an explicit publish choice. The release check correctly refused the two placeholder URLs in `robots.txt` and `sitemap.xml`. Real hosting and nested missing URLs still need live verification. |

## Reproducible cases and measurements

| Input | Expected and observed | Measurement |
| --- | --- | --- |
| Small nested ZIP | Group chat with 9 records, 4 matched files and 1 missing marker. Direct chat with 5 records. | Browser checks at both paths |
| Generated text | 1,000, 10,000, 100,000 and 250,000 parsed records in separate runs | Node parse and normalize took 31, 152, 1,330 and 4,668 ms |
| Large compressed ZIP | 250,000 records from one transcript, about 3.6 MiB compressed | Node import took 4,745 ms |
| Many attachments | 5,000 records and 2,000 tiny synthetic image entries. 20 references gave 8 matches, 12 missing, 0 ambiguous and 1,992 unused files. | Node import took 224 ms |
| Nested ZIP with unrelated text | One 2,000-record conversation | Node import took 47 ms |

The media case measures file count and matching. Audio and video fixtures exercise structure only. The largest Node process sample reached about 987 MiB across the benchmark run. It includes retained allocations from earlier cases. See `docs/reports/phase-01-node.json` for raw measurements.

### Initial mobile and desktop measurements

Medians in milliseconds over three fresh local browser contexts per profile, one worker, no artificial throttling. Load ends at the browser load event. Ready includes the visible landing heading and local font. Import runs from file selection through the visible first message and 1,000-record total. Automation overhead is included.

| Profile | Load | Ready | Import |
| --- | ---: | ---: | ---: |
| Pixel 7 emulation, Chromium | 122 | 296 | 246 |
| iPhone 13 emulation, WebKit | 130 | 417 | 504 |
| Desktop Chromium | 110 | 300 | 261 |
| Desktop Firefox | 274 | 488 | 595 |
| Desktop WebKit | 103 | 424 | 395 |

The local host serves files without internet latency. These values establish a development comparison only. See `docs/reports/phase-01-browsers.json` for the 15 observations. Both production directories contain nine files totaling 1,507,423 bytes, including the social preview and third-party notices.

## How to reproduce

Run from the extracted project folder with Node 22.24.0 and npm 10.9.11. The environment assignment below uses a POSIX shell. Windows instructions are in `docs/testing.md`.

```bash
npm ci
npm run check
npm run test:bench
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=3
VITE_TEST_BASE_PATH=/WhatsApp-Export-Reconstructor/ npm run test:e2e:subpath -- --workers=1
npm run test:e2e -- --grep "measures initial" --workers=1 --repeat-each=3
```

For a manual preview, run `npm run build` then `npm run preview`. Open the local URL Vite prints. Browser tests generate synthetic archives automatically.

### Files to review

- `src/core/parser.ts`, `pipeline.ts`, `storage.ts` and `src/store.ts` handle identity, failed imports and deletion outcomes.
- `src/App.tsx` and `src/screens/SettingsScreen.tsx` contain the routing, control and credit corrections.
- `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json`, `vite.config.ts`, `playwright.shared.ts`, `tests/` and `scripts/` define the repeatable checks.
- `.github/workflows/validate.yml` and `deploy.yml` separate validation and publication. `public/THIRD-PARTY-NOTICES.md`, `LICENSE` and the documentation now distinguish the project MIT license from the bundled assets. The existing contributor attribution is retained for maintainer review.

The source ZIP preserves all 112 original file paths. It adds checks, notices and reports. It excludes installed dependencies, generated builds, browser profiles, traces and private chats. The unchanged input `Whatsapp-Export-Reconstructor(1).zip` has SHA-256 digest `93bea86e30f357c5cc9bb008d12184b5f37e97ba16aca0fc11153c127db398bf`.

**Next decision.** Approve Phase 2 to work on direct TXT import, companion files, archive limits, cancellation, retry and predictable local removal. No Phase 2 work or publication has started.
