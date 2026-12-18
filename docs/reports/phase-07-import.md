# WhatsApp Export Reconstructor · Phase 7

**16 December 2026 · Mobile website and first import · Ready for review**

The first screen now opens the phone’s file picker in one tap. A single chat opens in the reader. For multiple chats, the first screen is a searchable list with message previews hidden by default.

## What to try

1. At 360 px, select **Import WhatsApp Chat**. For instructions, choose **How to export**, then Android, iPhone or Web. Privacy, storage and the source download are also in the phone menu.
2. Open a transcript with dates like 03/04. Select **Review transcript** to compare both readings for that chat. Keep reading in source order until the date order is known. The app only applies a correction after confirmation.
3. Select two chats, filter by title, participant or file, then choose **Show previews**. **Hide previews** removes message snippets from the page. The next visit starts with previews hidden. Names and chat titles remain visible.
4. Try an empty file, an unsupported backup or a TXT above the limit. The error screen explains how to recover. **Cancel this file** stops the current import while preserving completed chats. In a mixed batch, the retry shortcut jumps to the file list.
5. Save a source in Settings, then open **View storage**. Compare the file’s exact size with the estimate for the entire browser origin. **Delete saved copy** keeps the current chat open. **Clear all data** closes the session too. Both require confirmation. Original files remain on the device.

## Import measurements

Chromium 158.0.8127.0 on Linux, Pixel 7 emulation at 360 × 640, no CPU throttle. The button ended at 416 px. Each row is one synthetic TXT import in a fresh context. The network was disabled after the page loaded. No HTTP requests occurred during the measured work.

| Records | First progress frame | Reader frame | JS heap in MiB before → open → clear |
| ---: | ---: | ---: | ---: |
| 1,000 | 20.5 ms | 243.6 ms | 4.7 → 6.5 → 5.9 |
| 10,000 | 10.1 ms | 376.1 ms | 4.7 → 10.6 → 5.9 |
| 100,000 | 33.8 ms | 3,856.9 ms | 4.7 → 51.5 → 5.9 |

In 20 runs with 35,000 records, the 95th percentile from selection or retry to the first progress frame was **15.7 ms**. From the Cancel click, visible feedback reached the next animation frame in **10.2 ms** at the 95th percentile. The job had stopped and the cancellation message was present in **20.2 ms** at the 95th percentile. The test scrolled the page and checked that Cancel stayed on screen.

**Clearing a large chat.** Navigation retained the previous transcript until another interaction. It now keeps only an open-chat flag. After clearing 100,000 records, the immediate heap reading dropped from 38.8 MiB to 5.9 MiB. Two repeat cycles with distinct synthetic content measured 5.5 and 5.7 MiB after clearing. The earlier build opened that chat in 2.5 seconds. The table shows the final run. Individual run times vary.

Timing starts with the browser event and excludes time in the system picker. Frame callbacks approximate when the display updates. Heap measurements follow forced garbage collection and exclude media buffers and other browser processes. These results cannot establish performance on a physical phone.

## Verification

| Check | Result |
| --- | --- |
| Project | Node 22.24.0 and npm 10.9.11. Type checking, license notices, build and static checks passed. Lint reported 152 advisories and no errors. |
| Test suites | 376 standard checks passed. The four performance tests ran separately and passed. The Node import check covered a 250,000-record transcript, nested ZIPs and 2,000 media entries. |
| Browser coverage | 275 distinct root checks passed across desktop Chromium, Firefox, WebKit and emulated Pixel 7 and iPhone 13. Another 55 passed in Chromium under `/WhatsApp-Export-Reconstructor/`. Counts include reruns and exclude duplicate passes. |
| Offline comparison | The five views worked in both phone and desktop modes at 320 and 1,340 px. All 20 layouts and 40 enlarge-and-close checks passed without remote requests. |
| Downloadable source | All 126 ZIP entries matched their project files. The extracted download passed a clean install and project checks and reproduced the identical static site. |
| Publication | The separate release check still flags the production domain in `robots.txt` and `sitemap.xml`. The project remains unpublished. |

The initial root run passed 266 of 270 cases. The subpath run passed 53 of 55. The failures involved a source ZIP built before the file list was final, cancellation checks that ran after small jobs finished and a WebKit timeout under load. The 65 root and four subpath reruns passed, including one added active-chat check per root profile. Search and export tests now click the first enabled Cancel control and verify the result. After the memory fix, another 25 root and four subpath checks covered clearing, the source download and the first visit. The totals count each case once. The complete matrix was not repeated after the final memory change.

## Package and limits

The full phase ZIP contains 172 files, including the unchanged dependency lockfile and workflows, all source code, configuration, tests, documentation, measurements and the offline comparison. It excludes installed dependencies, build outputs, private exports, logs and browser traces.

- **Website and routing** changed in `Landing.tsx`, `ArchiveArt.tsx`, `home.css`, `index.css`, `main.tsx`, `App.tsx` and `components/ui.tsx`.
- **Import and storage** changed in `ImportFlow.tsx`, `Conversation.tsx`, `TranscriptReview.tsx`, `SourceControls.tsx`, `SettingsScreen.tsx`, `store.ts`, `core/source.ts` and `core/pipeline.ts`.
- **Build and checks** include the source ZIP generator and explicit input list, Vite configuration, first-import tests, measurement script and updated project documentation. See `docs/reports/phase-07-browser.json` and `phase-07-node.json` for the raw measurements.

The source button downloads a buildable ZIP from the site because a public repository URL has yet to be confirmed. Saved copies are unencrypted and limited to one original ZIP or TXT. Loose companion files remain in the tab. Browser storage estimates may include other applications sharing the same origin.

The guide was checked against the WhatsApp Help Center for [Android](https://faq.whatsapp.com/1180414079177245/?cms_platform=android&locale=en_US), [iPhone](https://faq.whatsapp.com/1180414079177245/?cms_platform=iphone&locale=en_US) and [Web](https://faq.whatsapp.com/1180414079177245/?cms_platform=web). Browser testing used synthetic data. Physical Android and iPhone export menus, native file pickers, assistive technology and permission-cleared real exports still need validation before launch.

**Phase 8 will follow approval.** It covers phone reader styles, message grouping, timestamps, media playback, selection and returning to the last reading position.
