# WhatsApp Export Reconstructor · Phase 6

**15 December 2026 · Downloads and redacted copies · Ready for review**

Built from the approved Phase 5 ZIP. The source package includes an offline phone and desktop comparison in `docs/reports/phase-06-comparison.html`. The five views use the same synthetic 452-record conversation.

## What to try

1. Open **Export → Review**. Check the number of records, the redaction state for each chat, the file policy and any omissions. **Preview selected records** and **Preview layout** now reach the end of the selection.
2. Choose **Marked**, **Selected** or **All search results**. Add a second conversation to save a ZIP with separate TXT and JSON transcripts for each chat. For a smaller download, **By month** saves one month at a time. Uncertain and undated records have their own group.
3. Choose **Share a redacted copy**. Original media starts switched off. Check replacements for names, phones, emails, source and attachment names. Add one custom phrase per line. Mark individual messages for text removal in the reader. Use **Preview what changes** before saving.
4. After generation, **Download file report** gives the file name, size, SHA-256, history and omissions. ZIP manifests cover every other file in the archive. A checksum identifies bytes and cannot establish authorship.

## Reopened downloads

| Check | Result |
| --- | --- |
| Preview and selection | The last SVG page matched the preview byte for byte. The June-only JSON contained the expected final record, source position and raw timestamp. Changing the range cleared the previous layout. |
| Two chats | All 1,201 search matches were present once in source order, split into 600 and 601 records. Same local message IDs in different chats stayed separate. |
| Redaction | Reopened TXT, JSON, CSV, HTML, ZIP and documentation files contained none of the protected test values. The HTML rendered all four test records, including mixed-script text. A protected title blocked download. The original message stayed readable. |
| Attachments | The copied JPEG matched the original bytes. The manifest mapped its record to a file and the missing attachment to a null path. Node independently reproduced the tested payload hashes and the monthly download checksum. |
| HTML boundary | The downloaded document embedded 12 MiB minus one byte and exactly 12 MiB. Both larger files, one and two bytes over, appeared by name in the review and the HTML omissions list. |
| Rendering | Five PNG pages reopened and passed checksum checks. The 72-page Image PDF opened with record 1,000 visible on the last page and no extractable text. |
| Cancellation | All 20 cancellations during HTML writing produced zero downloads. The same session then exported the 10,000 records to TXT. |

**Privacy boundary.** Detection covers generated text, file names, decoded attributes, archive entries and text before printing or rasterization. It cannot judge a picture, voice, file metadata, indirect clues or the final file created by the browser print dialog. Review the output. The sharing preset also withholds the source checksum in documentation bundles. Filtered documentation counts exclude unselected message and attachment removals.

## PDF decision

A six-page Chromium print test used local Figtree and Noto Naskh Arabic with system emoji fallback. All 39 record numbers, 340 repeated phrases in a long message and the final marker survived. Arabic and Urdu appeared joined and the emoji rendered. Poppler inserted spaces inside one Urdu word during extraction. Another reader reordered right-to-left text. The direct download therefore remains **Image PDF**. **Print / Save as PDF** is browser-dependent. Choose **HTML or TXT** for reliable selection and search. DOCX remains deferred.

## Measurements

Linux, Chromium 158.0.8127.0, emulated Pixel 7, no CPU throttling. All data was synthetic. Processing made zero HTTP requests after loading. Times include the initial 180 ms cancellation window and reading the downloaded bytes. Heap is a snapshot of JavaScript memory after export, excluding native graphics buffers.

| Format | Records | Time | Output bytes | Heap |
| --- | ---: | ---: | ---: | ---: |
| TXT, 95th percentile of 20 | 1,000 | 265 ms | 41,447 | 13 MiB |
| TXT, single run | 10,000 | 234 ms | 419,449 | 14 MiB |
| TXT, single run | 100,000 | 379 ms | 4,289,451 | 138 MiB |
| PNG, 1×, single run | 60 | 381 ms | 422,826 | 10 MiB |
| Image PDF, 1×, single run | 1,000 | 2,690 ms | 3,355,480 | 19 MiB |

Every TXT row matched the expected timestamp, sender, text and position. For 10,000 records, the Cancel control became available in 18 ms and cancelling during HTML writing reached the stopped state in 29 ms at the 95th percentile over 20 attempts. ZIP compression or synchronous processing can take longer to stop. PNG and Image PDF still reject more than 30,000 records. Actual phone capacity can be much lower. Start at 1× and split large jobs by month.

## Verification and handoff

| Check | Result |
| --- | --- |
| Clean install and build | Node 22.24.0, npm 10.9.11. Type checking, notices, production build and distribution verification passed. Lint reported 0 errors and 152 advisory warnings. |
| Automated tests | 376 unit and integration tests passed. All 4 opt-in performance cases passed separately. The Node benchmark imported a synthetic 2,000-file gallery in 211 ms. |
| Browser coverage | 240 passed at the root across desktop Chromium, Firefox, WebKit and emulated Pixel 7 and iPhone 13. Another 48 passed in Chromium at `/WhatsApp-Export-Reconstructor/`. |
| Offline comparison | Both viewport modes and all five views worked at 320 and 1,340 px. All 40 enlargement and close checks passed without remote requests. |
| Release status | No publication. The separate release check flags production-domain placeholders in `robots.txt` and `sitemap.xml`. Physical phones, real exports and assistive technology need separate review. |

The 162-file source ZIP includes configuration, lockfile, workflows, tests, synthetic fixtures, comparison and documentation. It excludes installed dependencies, builds, traces, private archives and personal media. The source was re-extracted and checked against the working files.

Core changes are in `src/core/export/`, `src/core/redaction/` and `src/core/evidence/`. UI changes cover `ExportScreen.tsx`, `ExportReview.tsx`, settings, the store and print styles. The two new dependencies are Noto Naskh Arabic under OFL-1.1 and @noble/hashes under MIT. Tests and reproduction steps are in `docs/testing.md`. Raw measurements are in `docs/reports/phase-06-browser.json` and `phase-06-node.json`.

**Next, pending approval** — Phase 7 builds the mobile website and first-import journey, including the privacy explanation, file selection, progress, recovery and the first successful chat opening.
