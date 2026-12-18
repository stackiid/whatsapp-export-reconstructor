# WhatsApp Export Reconstructor · Phase 4

**15 December 2026 · Attachment matching and review · Ready for owner review**

The reader now keeps each nested chat’s files separate. If more than one file could belong to a message, you can compare the candidates and decide. A failed preview leaves the original file available.

## Try it on a phone

1. Open a ZIP or TXT. Under a message with a duplicate filename, tap **Compare files**. You can also open **Media → Review** and filter by status.
2. Check the caption, file paths and thumbnails. Tap **Link** on a candidate, choose a separate file from your device or leave the message unresolved.
3. Open **View message** to check the result. The reader and exports say **Linked by you** or **File added by you**. Use **Media → Your links → Undo link** to restore automatic matching.
4. **Media → Counts** separates the current chat’s references from the archive’s distinct files. **Download counts only** saves fixed labels and numbers. The full archive health report still includes filenames and titles.

**Links are session-only.** Reloading, removing the source or replacing the companion set resets them. Saving the original source does not save these choices. A media-enabled export can include a file you supplied, so review your choices before sharing. Nothing in this feature recovers media that the export omitted.

## What the reader can establish

| Situation | Result |
| --- | --- |
| Two nested chats name the same photo | Each uses its own bytes. Neither can select the other chat’s file. |
| A path is written explicitly | Match within the source by container-relative or transcript-relative path. A wrong path stays unresolved. |
| Multiple eligible files have the same name | A bare name remains ambiguous, even when sizes match. Files still awaiting a decision stay out of Unused. |
| The export says media was omitted | Show **Omitted** separately from a named file that is **Missing**. |
| A document or codec has no inline preview | Keep the link, show the reason and offer the original download. |

Case and accents matter. The matcher normalizes equivalent Unicode forms and slash direction. Transcripts sharing the same folder share a file pool. When the source contains no distinguishing evidence, the reader leaves the choice to you.

## Verification

| Check | Result |
| --- | --- |
| Clean installation and production build | Passed with Node 22.24.0 and npm 10.9.11. TypeScript and dependency notices passed. Lint reported 0 errors and 117 advisory warnings. |
| Unit and integration tests | 350 passed, including 13 new attachment tests. Four opt-in benchmarks passed separately. |
| Root production preview | 180 passed across desktop Chromium, Firefox and WebKit plus emulated Pixel 7 and iPhone 13. |
| Project preview | 36 passed in desktop Chromium at `/WhatsApp-Export-Reconstructor/`. |
| Original data | Nested ZIP tests compared original file bytes. A separate offline Chromium run linked a transparent WebP sticker, checked labels in JSON, CSV, text and HTML, and verified the exported file byte for byte. It made zero HTTP requests after loading. |
| Preview lifetime | Four consecutive viewer cycles returned the new preview URL count to zero in each browser profile. Audio was paused and detached on close. Failed video preview retained the original download. |
| Narrow layouts | At 320 px, controls stayed below the chat, a 640 px photo produced a 360 px thumbnail, and opening the message retained the full image and caption. |
| Distribution | The root build contained 9 files. The main HTML was 856,677 bytes, up from 842,808 in Phase 3. The separate release check still blocks both deployment placeholders in `robots.txt` and `sitemap.xml`. |

An early browser run received a 404 while a second command rebuilt the same preview directory. The final runs used an isolated copy and sequential builds. The browser tests used an external Chromium executable and temporary profiles for WebKit storage checks. A Firefox run reported a playback error after decoding WAV metadata. The fallback kept the file linked. The tests verify cleanup and downloads. Audible playback and codec support still need checks on actual devices.

## Measurements and source files

In a single Linux Node run, a 5,000-record fixture with 2,000 media entries imported in **180 ms**. A two-level ZIP took **33 ms**. A 250,000-record ZIP took **3.654 s**. Browser checks were running on the same host. These measurements describe synthetic workloads and cannot predict phone performance.

The project contains the full measurements in `docs/reports/phase-04-node.json` and an offline phone and desktop comparison in `docs/reports/phase-04-comparison.html`. Select the chat or gallery to compare the same synthetic ZIP across phases.

The main changes are in `src/core/associate.ts`, `mediaLinks.ts`, `resources.ts`, the parser, import pipeline, health, redaction and export modules, `src/store.ts`, `src/components/messages.tsx` and the gallery and conversation screens. The new regression suites are `tests/unit/phase4-media.test.ts` and `tests/e2e/attachments.spec.ts`. JSON schema 3 records the written reference, selected file, link method and preview status. The internal migration handles normalized versions 1 and 2. Public import remains ZIP and TXT only.

## Handover

This is a source delivery. The ZIP retains the previous project files, lockfile, configuration, workflows, tests and documentation. It excludes installed packages, build output, browser traces and private chat files. All verification used synthetic data. No public deployment occurred.

**Phase 5 awaits approval.** It covers opening long histories at a specific message, paged search beyond 400 matches, returning to the same result and keeping marks and alignment choices separate for each chat.
