# WhatsApp Export Reconstructor · Phase 9

**Responsive workspace · 16 December 2026 · Ready for review**

Phase 9 starts from the approved Phase 8 source ZIP. The workspace and automated checks are complete. Real-device and screen-reader verification remain open. This build has not been published.

## Review the changes

Open `WhatsApp-Export-Reconstructor-Phase-09-Comparison.html` locally. Start with **Phone**, then switch to **Tablet** and **Desktop**. Click any image to enlarge it. Relative links in this report resolve inside the complete project ZIP, which includes the [embedded comparison](phase-09-comparison.html) under `docs/reports`. All 30 images use synthetic conversations in Phase 8 and Phase 9 of this app. The comparison has no external assets.

| Try this | Expected result |
| --- | --- |
| Import multiple ZIP or TXT files and open a conversation | The list shows the source archive. The selected chat is in view. Excerpts start hidden. |
| Filter by Groups, Marked or With media | The list uses conversation type, actual pins, favorites and bookmarks, or linked files. A reading position alone does not count as a mark. |
| Turn on previews and then hide them | Last-message excerpts appear and disappear. The active chat, names and archive filenames stay visible. |
| Switch chats after jumping to a record | The reader resumes at the same record and offset. The marker refers to a local record, with no invented unread count. |
| Search, open a result, then use browser Back and Forward | The open sheet closes first. The results and reader retain their context. Navigation stores anonymous step numbers in browser history. Chat identifiers and result references live in tab memory. |
| Select a record, resize and open export | The selection stays with its conversation. Preview the redaction and verify the downloaded copy before sharing. |

Use **Ctrl or Command + K** to find a chat, **Ctrl or Command + Shift + F** to search messages, **Alt + Up or Down** to switch filtered chats and **F3** or **Shift + F3** to step through results. **Esc** closes the current view. **?** opens the shortcut guide outside text fields. Visible controls also support these tasks.

## What changed on screen

| Viewport in CSS pixels | Phase 8 | Phase 9 |
| --- | --- | --- |
| Phone, 390 × 844 | Single reader and separate tools | The reader or current tool uses all 390 px. The library adds category filters and archive filenames. |
| Tablet, 1024 × 768 | A general navigation rail and the reader | A 56 px rail and 307 px chat list sit beside a 661 px reader. A 480 px tool panel overlays part of the reader. |
| Desktop, 1366 × 850 | Tools replace the reader | A 64 px rail and 355 px chat list stay visible. Opening the 430 px tool panel leaves 517 px for the conversation. |

The layout changes at 860 and 1240 CSS pixels. Participant details use a right-side sheet when space permits. The app keeps search, gallery and export scroll positions separately. A temporary session returns to import on reload. Saving a source and retaining search history still require explicit opt-in.

Visual and keyboard checks identified a search field that consumed Alt + Down, a small clear button, incomplete accessible labels, an offscreen selected chat and an overly broad gallery grid rule. The revised layout keeps the selected row visible and gives each image its whole thumbnail cell. Existing test selectors now target the corresponding pane when the same text appears in the reader and a tool.

## Verification

| Check | Evidence |
| --- | --- |
| Project checks | TypeScript, lint, 395 standard tests, third-party notices, production build and normal distribution verification passed. The four opt-in performance tests passed separately. |
| Browser journeys | 65 of 65 focused checks across Chromium, Firefox, WebKit and two mobile emulations. Thirteen scenarios per profile included import, navigation, search across 1,201 hits, calendar, attachment decisions, redaction, download and offline processing. All 20 workspace checks passed again on the final build. |
| Project directory hosting | All 63 Chromium checks passed. Used the local path `/WhatsApp-Export-Reconstructor/`. The public URL is still unconfirmed. |
| Privacy | The network contract recorded initial requests, disabled networking after load, imported a synthetic ZIP, searched, opened analytics and downloaded a CSV. It found zero later HTTP requests, verified expected text and checked that the protected number was absent. The workspace tests checked sample identifiers in the URL, current history entry and local and session storage. Storage tests checked explicit saves, removal and reload. |
| Layout and focus | The final light-theme comparison covers five views at three sizes per version. No horizontal pane overflow appeared in the Phase 9 measurements. A separate dark-theme pass covered 32 layouts at eight size and text settings, including 320 px and 200% root text. Three chart tables opened with data. The list returned to its 377 px scroll position after analytics. |
| Accessibility | axe-core 4.14.1 ran locally on 15 light-theme views with WCAG A and AA tags through 2.2. It reported 381 rule passes and no violations. Twelve rule instances covering contrast and visible text in accessible names need manual review. The checks also exercised focus return and keyboard navigation. |
| Comparison | All 15 image pairs opened offline at both 320 and 1340 px. All 60 enlargement and dismissal checks passed with no remote requests. |
| Release validation | Strict release mode flagged the production-domain placeholders in `robots.txt` and `sitemap.xml`. These remain explicit release blockers until the host and repository are confirmed. |

## Performance and file checks

Linux x64, Node 22.24.0 and Chromium 158.0.8127.0. Synthetic data only. The phone profile uses Pixel 7 emulation with no CPU throttle. The import run uses a 360 × 640 viewport. Times include rendering or automation where identified in the measurement files. They do not predict physical phone performance.

| Records | Cold open to reader frame | JS heap before / open / cleared | First search page, P95 | Count complete, P95 | Jump, P95 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 152.8 ms | 4.8 / 6.8 / 6 MiB | 118 ms | 118 ms | 129 ms |
| 10,000 | 448.5 ms | 4.8 / 10.9 / 6 MiB | 121 ms | 121 ms | 135 ms |
| 100,000 | 1,826.7 ms | 4.8 / 51.7 / 6 MiB | 136 ms | 239 ms | 198 ms |

Cold opens and heap measurements are one run per size. The separate search and jump runs use 20 actions per size. Their 100,000-record fixture uses longer messages and took 2,479 ms to open. Search cancellation on that fixture took 5 ms to show feedback at P95. P95 is the 19th value after sorting 20 measurements. The reader mounted at most 96 records in the navigation run. Heap figures cover JavaScript and exclude native image and video buffers.

| Responsiveness measure | Proposed target | Emulated result, P95 |
| --- | ---: | ---: |
| Opening progress, next frame | 100 ms | 16.4 ms · within target |
| First search results at 10,000 records | 300 ms | 121 ms · within target |
| Import cancellation feedback, next frame | 500 ms | 13.9 ms · within target |

- **Cancellation.** Twenty imports of a 35,000-record transcript stopped during parsing. The cancelled state appeared in the page after 24.4 ms at P95. Frame timing and the cancelled state are distinct observations. Twenty HTML exports cancelled during writing produced zero downloads. The export stopped in 26 ms at P95.
- **Gallery.** The test imported 2,000 copies of one 40 × 30 PNG under distinct filenames. Import took 1,048 ms. The first gallery thumbnail decoded in 171 ms. The gallery grew from 24 to 48 cards on request, restored the 840 px scroll position and cleared successfully. This is a file-count check. Large real photographs require separate capacity testing.
- **Downloaded files.** Each line was checked against the expected source sequence in TXT exports of 1,000, 10,000 and 100,000 records. The 1,000-record TXT took 252 ms at P95 over 20 runs. Single runs at 10,000 and 100,000 records took 296 and 585 ms. The PNG bundle passed page hash and image checks. The image PDF had 72 pages. The HTML check embedded both inputs up to 12 MiB and listed the two larger inputs as omissions.
- **Local processing.** The browser benchmark runs reported zero post-load HTTP requests. The separate Node checks included nested ZIPs, 2,000 media entries and a 250,000-record import. These results establish fixture coverage. The proposed phone targets still need verification on a physical device.

## Files and reproducibility

The complete ZIP contains 200 project files. It retains the approved dependency lockfile, license, build configuration, public assets, workflows, prior reports and tests. The in-app source download is a smaller 139-file build snapshot. The source package excludes installed dependencies, build output, caches, browser traces and user archives.

| Area | Main files |
| --- | --- |
| Layout and routing | `src/App.tsx`, `src/main.tsx`, `src/workspace.css`, `src/store.ts`, `src/core/workspace.ts`, `src/screens/Workspace.tsx` |
| Shared controls and history | `src/components/ChatFilters.tsx`, `navigation.ts`, `icons.tsx`, `ui.tsx`, `messages.tsx` |
| Reader and tools | `src/screens/ImportFlow.tsx`, `Conversation.tsx`, `SearchScreen.tsx`, `GalleryScreen.tsx`, `ExportScreen.tsx` |
| Automated checks | `tests/unit/workspace.test.ts`, `tests/e2e/workspace.spec.ts` and the attachment, export, navigation and phone reader specifications |
| Build and guidance | `scripts/measure-gallery.mjs`, `scripts/source-files.json`, `README.md`, `CHANGELOG.md`, `docs/testing.md`, `docs/ui-design-system.md` |

The archive check reopens each ZIP entry, verifies its CRC and contents and compares all 139 source snapshot files with the full package. A clean build from the extracted ZIP is compared byte for byte with the original production build.

Use Node 22 and run `npm ci`, then `npm run check` and `npm run preview` in the extracted project folder. See [testing instructions](../testing.md) for browser and benchmark commands and the [format support matrix](../whatsapp-format-support.md) for evidence by variant.

The full ZIP includes [screen measurements](phase-09-screens.json), [accessibility results](phase-09-accessibility.json), [dark-theme reflow](phase-09-reflow.json), [Node workloads](phase-09-node.json), [browser import and cleanup](phase-09-browser.json), [search and navigation](phase-09-navigation.json), [gallery results](phase-09-gallery.json) and [export results](phase-09-export.json).

## Remaining checks and Phase 10

- Physical Android Chrome and iPhone Safari, VoiceOver, TalkBack, a desktop screen reader and actual 200% browser zoom still require hands-on checks. Enlarged text and reduced viewport width are recorded separately. No permission-cleared native WhatsApp reference screenshots were available. Exact native visual parity remains unverified.
- Before launch, run the complete browser matrix on the approved revision, verify real-device capacity and accessibility, review the bundled licenses and maintainer information, and confirm repository ownership and the public URL.
- After Phase 9 approval, Phase 10 covers release documentation, production metadata, the Pages deployment rehearsal and publication once the outstanding checks pass. Only the built site belongs on Pages. No live deployment was performed in Phase 9.

Independent open-source project. WhatsApp and Meta do not sponsor or endorse this tool.
