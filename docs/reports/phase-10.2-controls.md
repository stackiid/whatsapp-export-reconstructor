# WhatsApp Export Reconstructor 10.2

**Version 10.2.0 · 20 December 2026 · Local release for review**

Open the [interactive comparison](phase-10.2-comparison.html) to compare seven views of 10.1 and 10.2. Try the Privacy links on the Home tab to see how the underline moves. Select a screenshot for the full view. The examples use invented messages.

## What changed

- The original two-tone speech bubbles from Phase 10 appear in the header, footer, browser tab, installed app icon and fallback page. Font Awesome Free Solid still supplies the controls. All of these assets load locally.
- A permanent circular outline and contrasting fill frame the sun and moon. The header and the desktop chat rail both use this design.
- Text links in the header, mobile menu and footer draw a green underline from the left on hover or keyboard focus. The transition respects reduced motion.
- Scroll away from the end of a chat to reveal the round double chevron. It floats above the bottom toolbar, so the other actions keep their positions. Its accessible name is “Jump to latest message.” It disappears at the end of the conversation.
- Dropdowns now share a themed menu for library sorting, archive status, calendar month, export month, page size and preview chat. A checkmark shows the committed value. Long options wrap, and the list can open upward or scroll inside the available space.
- Primary actions, filters, segmented buttons, the reader toolbar and menus use tighter spacing. The two export date fields align at their lower edge. The primary import target stays 44 pixels tall. Standard touch actions use 44 pixels and compact touch controls use 38 pixels.

## Desktop measurements

The following dimensions came from Chromium with a 1536 × 729 CSS pixel viewport and the same fictional conversation in each release. Button dimensions exclude the surrounding padding of the toolbar or group.

| Control | 10.1 | 10.2 |
| --- | ---: | ---: |
| Import WhatsApp Chat | 282 × 60 | 241 × 44 |
| Source code | 162 × 46 | 147 × 38 |
| WhatsApp-faithful | 116 × 60 | 152 × 32 |
| Export theme option | 116 × 36 | 119 × 32 |
| Page size | 504 × 46 | 504 × 38 |

The appearance control gives the longer label more horizontal space. Both appearance and theme options now fit on one line at this width.

## Using the menus

Select the field to open the list. With a keyboard, use Enter or Space to open, arrow keys to move, Home or End to reach an edge, and typing to find a label. Enter or Space confirms a choice. Escape, Tab or a click outside dismisses a pending choice. In the Jump dialog, the first Escape closes an open list and keeps the dialog on screen.

## Verification

| Check | Result |
| --- | --- |
| TypeScript and standard unit tests | Type checking passed. 406 tests passed. The four opt-in performance tests were outside this interface review. |
| Lint and third-party notices | Both passed. Lint also reported non-blocking style warnings, including sequential actions in browser tests. |
| GitHub Pages project path | All 71 Chromium tests passed at `/whatsapp-export-reconstructor/`, including the 100,000-record navigation test, network checks and offline reopening. |
| Selected browser checks | Six scenarios passed on each of five profiles across the completed runs. They covered the header and footer, the floating arrow, library menus, analytics navigation, monthly export and the offline TXT plus JPEG regression. |
| Dark touch layout | All six menus were opened and used at 360 × 640 with emulated touch, 30 months of synthetic data and a long chat name. Each popup stayed within the visible area. Escape closed the calendar list without dismissing Jump. |
| Comparison file | All fourteen full-size images opened and closed at both 1280 and 360 pixels wide. No external requests were made. |
| Clean build | Installed the dependencies from the lockfile in a separate directory, regenerated the logo assets and rebuilt the site from the in-app source download. All ten files matched the tested Pages build byte for byte. |

The browser review used desktop Chromium, Firefox and WebKit plus mobile Chromium and WebKit. The full 71-scenario suite ran on the Chromium project path. The other profiles received the six targeted scenarios above.

An early check used the multi-chat Back action after loading a single chat. The test now opens Manage files. Two mobile WebKit cases timed out during import while other jobs were running. Both passed in isolation with the same timeouts and assertions. The earlier desktop WebKit reload failure did not recur during this review.

The checks used Playwright browser profiles. Mobile sizes and touch were emulated. The screenshots and test exports contain fictional data. The supplied personal screenshots are excluded from the source and Pages archives.

## Release status

The Pages package uses the path `/whatsapp-export-reconstructor/` and the repository `stackiid/whatsapp-export-reconstructor`. This is a local review release. The public repository, Actions settings and live website were left unchanged.
