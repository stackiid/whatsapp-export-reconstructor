# WhatsApp Export Reconstructor · Phase 5

**15 December 2026 · Navigation, search and local statistics · Ready for review**

Phase 5 builds on the approved Phase 4 source. Search now reaches every match. You can open a message in context, move between matches and return to the same result. For a visual walkthrough, open the accompanying comparison in a browser and switch between Phone and Desktop.

## What to try

1. In **Search**, put a phrase in quotes. Combine it with a participant, message type, date range, attachment filename and media state. Cancel a count in progress or restart it. Results appear 50 at a time.
2. Choose **Show surrounding messages**, then **Previous**, **Next** and **Return to results**. The back arrow takes you to your original reading position. **Jump** opens a specific record or day.
3. Compare **Select page** and **Select all**. Each replaces prior selections within the search scope. Across multiple chats, export each conversation separately. **This is me**, local labels, selections and redaction choices belong to one chat and last for the session. A local label leaves the exported name intact. Marks and reading positions can be saved with the source.
4. Open **Analytics** to see the imported period, partial histories and separate counts for uncertain and other undated records. Every chart has a table. Choose a day to open its first record in source order. Across chats, the first matching chat in the list opens. Confirm an uncertain date order in transcript review to update the calendar.
5. Open **Media → Links** or **Documents** to find the original message. Web addresses are displayed as text. The app makes no web preview request.

## Review evidence

| Check | Observed result |
| --- | --- |
| 1,201 matches in two chats | All 600 and 601 records appeared exactly once, including repeated message IDs. Page 25 contained one result. Selecting that page selected one record. Selecting all selected 1,201 across both chats. Navigation crossed the boundary in both directions. |
| Return to the result | Match 1,201 regained focus. Match 1,175 returned to within two pixels of the original scroll position. Leaving search restored the original chat. |
| 100,000 records | Direct jumps to records 50,000 and 100,000 rendered 96 message rows. Cancelling discarded the partial count. Restart found all 100,000. The top row and offset survived a changed image height, viewport rotation, a gallery visit and 320 px reflow in a separate test. |
| Combined filters | Only records 2 and 7 matched the independently specified list. Original accents, Urdu, Arabic-script text, ligatures, flags and combined emoji stayed intact in the tested cases. |
| Chat isolation | Two people named Noor had independent alignment, marks, redaction settings and selections. Reopening the downloaded JSON confirmed 601 records from the selected chat, its last message and the original name. The local label was absent. |
| Calendar and links | A 30-month fixture opened the earliest record for a repeated date. The link and document led to records 31 and 32 offline. Processing made zero HTTP requests after loading. |

## Automated checks

| Check | Result |
| --- | --- |
| Install and build | Node 22.24.0 and npm 10.9.11. Clean lockfile install, type checking, notices, production build and distribution verification passed. Lint had 0 errors and 123 advisory warnings. |
| Unit and integration | 363 passed, 0 failed. The 4 opt-in performance cases skipped by the ordinary suite all passed separately. |
| Production preview at the root | 210 passed, 0 failed, 0 skipped. Each of five profiles ran 42 tests. Desktop Chromium, Firefox and WebKit plus emulated Pixel 7 and iPhone 13. |
| Project path | 42 passed, 0 failed, 0 skipped in desktop Chromium at `/WhatsApp-Export-Reconstructor/`. |
| Offline comparison | All five views in both viewport modes opened at 320 and 1,340 px. All 40 enlargement and close checks passed with no external requests. |
| Publication | The normal build has 9 files. The separate release check remains blocked by two production-domain placeholders in `robots.txt` and `sitemap.xml`. Nothing was published. |

## Measurements

Linux, Chromium 158.0.8127.0, emulated Pixel 7, no CPU throttle. The browser used a fresh context for each synthetic TXT size and went offline after loading. Import and JavaScript heap are single observations per size. The three timing columns on the right give the 95th percentile of 20 repetitions each.

| Records | Cold import | Heap after import | Jump to first or last | First search page | Complete count |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 153 ms | 8 MiB | 34 ms | 111 ms | 111 ms |
| 10,000 | 211 ms | 13 MiB | 33 ms | 110 ms | 110 ms |
| 100,000 | 1,344 ms | 107 MiB | 34 ms | 118 ms | 142 ms |

Search timing starts with the input event and includes the 90 ms delay. The first page can be read while counting continues. Selection becomes available when counting finishes. At 100,000 records, cancellation feedback took **4 ms** at the 95th percentile over 20 attempts. A separate Node test measured **1.21 ms** from abort to completion of the counting task at the 95th percentile over 20 attempts. These measurements cover different environments.

The Node benchmark counted all 100,000 records for each search, taking 23–32 ms per query. A ZIP with 2,000 media entries imported in 151 ms. Raw data is in `docs/reports/phase-05-browser.json` and `phase-05-node.json`. Reproduction commands are in `docs/testing.md`.

## Source and limits

The ZIP contains the lockfile, configuration, workflows, test fixtures, documentation and offline comparison. It excludes dependencies, build output, private archives, personal media and browser traces. The main changes are in the search, workspace, marks, analytics and export serialization modules, the session store, message rendering, reader, search, analytics, gallery and export screens. New files include `useReaderWindow.ts`, `ActivityCalendar.tsx`, `phase5-navigation.test.ts`, `navigation-search.spec.ts` and `measure-navigation.mjs`.

The complete match list uses memory proportional to the number of hits. All fixtures were synthetic. Physical phones, assistive technologies and private real-world exports still need separate checks. The current export preview shows the first 400 records even when a download contains more.

**Phase 6 awaits approval.** It covers full export previews, separate transcripts in a multi-chat ZIP, redaction and omission checks, and verification of the files people download.
