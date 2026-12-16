# WhatsApp Export Reconstructor · Phase 2

**15 December 2026 · Import, cancellation and local storage · Ready for review**

You can open a WhatsApp TXT directly, attach its photos or documents, and retry one failed file without losing other chats. Opening a file leaves the saved copy alone. The app still runs locally in the browser. No site was published.

## How opening and saving work

| Action | What happens |
| --- | --- |
| Open or drop files | ZIPs and TXTs can share a batch. A renamed TXT needs recognizable WhatsApp timestamps. Generic notes and unsupported backups produce guidance. |
| Choose companion files | Select the loose media for one TXT together. Another selection replaces that set. Files with ambiguous matches remain unresolved. |
| Cancel this file and retry | The reader releases partial results, keeps completed chats and continues with later files. Retry uses the original selection while it remains available. |
| Save on this device | Confirm storage of one original file. A ZIP retains its packaged attachments. **A saved TXT contains only the transcript. Select loose media again after reload.** |
| Replace saved copy | Confirm which file to replace. A stale confirmation cannot overwrite a different copy saved in another tab. |
| Delete saved copy | Delete the browser copy while keeping the open chat in memory. |
| Remove | Close the selected source and delete its saved copy if it owns the slot. |
| Clear all data | Close all chats and clear local app data, including preferences. Original files and previous downloads stay untouched. |

Chats open in memory by default. Only the saved source keeps its reading positions and marks across sessions. Optional search history starts off and can include searches from any open chat. The app does not encrypt browser storage. The browser may clear it or refuse writes.

## Engine changes

The reader checks sizes before hashing and reuses the bytes for decoding. A failed hash no longer causes a second full read. SHA-256 identifies exact duplicates when available. Equal filenames and sizes alone never merge different files.

ZIP limits remain 64 MiB per archive, 64 MiB per expanded entry, 32 MiB per transcript, 256 MiB expanded in total, 20,000 entries and nesting depth 3. Nested containers and their contents share the budget. Streamed reads enforce byte limits. Compression checks remain active. Hashing has a separate 64 MiB ceiling.

Each source keeps its own progress, inventory, timings and resources. Parsing, media matching and indexing yield to the browser at checkpoints with a 12 ms target. A single long line, directory read, decode or Web Crypto operation can delay cancellation. We kept the current limits and deferred a worker pending phone measurements.

## Verification

| Check | Result |
| --- | --- |
| Clean install, TypeScript, dependency notices and build | Passed with Node 22.24.0 and npm 10.9.11 |
| Lint | 0 errors, 110 warnings, up from 104 in Phase 1 |
| Unit and integration tests | 300 passed. All four opt-in benchmarks passed separately. |
| Production preview at `/` | 155 passed across desktop Chromium, Firefox, WebKit and emulated Pixel 7 and iPhone 13 |
| Preview at `/WhatsApp-Export-Reconstructor/` | 31 passed in desktop Chromium |
| Narrow layouts | No horizontal page overflow at 320 or 390 px on landing, reader, settings and save screens |
| Distribution check | Both paths passed. Release mode correctly blocked placeholder addresses in `robots.txt` and `sitemap.xml`. |

Tests covered mixed batches, true duplicates, different bytes under identical names, nested limits and cancellation at all eight stages. Browser tests cancelled a 35,000-message TXT during parsing and retried it. A separate case opened a JPEG with a TXT offline and confirmed the loose file was absent after restoring the saved TXT.

With A saved and B open, removing A kept it gone after reload. Removing B instead preserved A. Replacement restored B and clearing all data left an empty reload. Simulated quota and deletion failures preserved the earlier state.

### Measurements and limits

One Linux Node run imported a 250,000-record ZIP in 3,310 ms, a ZIP with 2,000 media entries in 195 ms and a nested ZIP in 35 ms. Hashing 64 MiB took 360 ms. The process reached about 1,055 MiB resident memory across the benchmark suite. See `docs/reports/phase-02-node.json` for individual samples.

A 1,000-record import took 338 ms in the Pixel 7 profile and 572 ms in the iPhone 13 profile during a concurrent test run. These are single synthetic samples. Physical phones and owner-provided private exports remain untested. Chromium used an external executable because the managed download failed. WebKit storage checks used a temporary standard profile because private browsing can reject file writes.

### Files and reproduction

The main changes are under `src/core/` in source reading, archive handling, integrity, resources, import scheduling, parsing, matching, indexing, storage and the pipeline. `src/store.ts`, `src/App.tsx`, `src/components/SourceControls.tsx` and the import, reader, search and settings screens connect those changes. Coverage lives in `tests/unit/import-lifecycle.test.ts` and `tests/e2e/import-flow.spec.ts`. The ZIP includes the complete source, lockfile, configuration, tests and documentation.

```sh
npm ci
npm run check
npm run test:bench
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=3
VITE_TEST_BASE_PATH=/WhatsApp-Export-Reconstructor/ npm run test:e2e:subpath -- --workers=1
```

**Next, after approval of Phase 3**, focus on transcript fidelity, source lines, ambiguous dates, unreadable records and a private comparison across export formats.
