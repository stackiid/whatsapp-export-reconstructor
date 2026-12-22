# WhatsApp Export Reconstructor 10.3

20 December 2026 · Local release candidate for the [configured project](https://stackiid.github.io/whatsapp-export-reconstructor/)

[Compare 10.2 with 10.3](phase-10.3-comparison.html) in a browser. The eight views use fictional conversations. The comparison is self-contained and works offline.

## Try the changes

1. On Home, select **Features**. Switch between **Search**, **Media** and **Saved** in the fictional Weekend crew chat. No personal export is needed for this tour.
2. Scroll to **Privacy by default**. The offline check, storage controls and sharing guide explain how to keep control of your files. The platform guide still covers Android, iPhone and Web.
3. Open **FAQ**. Eight answers expand and collapse, with links to relevant settings. Closed answers leave the keyboard tab order. Use the circular theme switch to change colors smoothly.
4. Import an export and scroll up. The double chevron is 34 pixels across with a mouse or 36 on a touchscreen with a 44-pixel tap area. It eases to the latest record. Scroll manually to stop. The reader keeps a limited number of messages on screen even in long transcripts.
5. Open a message containing an address. Recognized web links, email addresses and international phone numbers are clickable. In **Media → Links**, use **View message** to read the surrounding chat without following the address.
6. Open a dialog or panel and close it. Centered dialogs and the media viewer zoom. Bottom sheets and side panels slide. Turning on the device’s reduced-motion setting skips the animated movement.

The initial loader appears before the app script arrives. On an internal page change, the top progress bar follows the new view through rendering and font readiness. Home fades in over 360 ms and other pages over 240 ms. The app does not test internet speed or collect hardware details. Loading time follows the actual work, so a fast transition can be brief.

## Privacy and limitations

The reader parses and searches exports in the browser. By default, closing or reloading the tab discards the active conversation. Saving an original file in the browser is optional. A separately chosen attachment does not become part of a saved TXT. Clearing the reader leaves source files, downloads and copies shared elsewhere untouched.

The hosting service receives normal requests when the site loads. Opening a web link can reveal the destination URL and connection information to another site. The reader requests no previews and sets no-referrer and no-opener behavior for its links. A phone or email link can start another app. Check the address first. Relative paths, unsafe schemes, malformed addresses and unrecognized bare domains stay as text.

A shared browser profile, extensions, other software on a device and recipients of downloads are outside the reader’s control. No absolute security guarantee is possible. For a shared computer, leave saving off and remove downloaded copies when finished. Report issues with made-up examples only.

## Verification

| Check | Result |
| --- | --- |
| Clean installation | Node 22.24.0 and the committed dependency lockfile. The clean Pages build matched all nine files tested at the project path byte for byte. |
| Project checks | TypeScript, lint, third-party notices, local build and distribution checks passed. The linter reported nonblocking warnings. 409 unit tests passed. Four opt-in benchmarks were skipped. |
| Pages path | All 74 Playwright tests passed in Chromium under the configured GitHub Pages path with two workers and no retries. |
| Other profiles | Seven focused checks passed on each of mobile Chrome, mobile WebKit, desktop Firefox and desktop WebKit. They cover the tour, external link activation, phone layout, offline reopening, search focus, participants and the latest arrow. The arrow size check passed twice each on desktop and mobile Chromium. After the last panel changes, three more checks passed on all four profiles for rapid Export reopening, initial keyboard navigation and gallery state across screen sizes. |
| Rendering | Slowing the document response exposed the inline loader before the app arrived. The browser recorded both FAQ transitions, color transitions, page fades and panel entrances and exits. Interrupting the latest scroll kept its position. The completed scroll had a zero-pixel gap. |
| Long chats | The 100,000-record navigation scenario returned to a 96-message window. The 1,201-hit search scenario restored the same result, focus and scroll position. |
| Network behavior | Import, search, analytics, redaction and CSV export completed offline with no HTTP requests after startup. A separate intercepted link test observed zero requests to the destination before the click and one after it, with an empty referrer and no opener. |
| Layout | Checked Home at nine widths from 320 to 1,366 pixels. The offline comparison opened all 16 images at desktop and phone widths. |

### What the browser tests caught

- Returning to Search during a slide-out could leave focus behind. New controls now restore focus to the selected result.
- Closing Media and reopening it immediately could reset the selected tab. Reopening Export could shift the saved position while the chat list appeared. Panels now keep their width and save their state on departure. Twelve rapid Media cycles kept the Links tab selected and eight Export cycles kept the same 300-pixel offset.
- Two checks ran ahead of the interface on slower devices. The keyboard check now waits for the header before pressing Tab. The arrow check measures both dimensions after the entrance animation ends.

Browser tests used synthetic data and emulated phones. Physical-device checks and independent security review remain separate. The full source archive contains the development project, tests, license, documentation and workflows. Source download controls and the former embedded source archive have been removed from the site. Third-party notices and GitHub Issues remain available.

This delivery makes no changes to the remote repository or live site.
