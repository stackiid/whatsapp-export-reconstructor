# WhatsApp Export Reconstructor 10.1

**Version 10.1.0 · 19 December 2026 · Local release for review**

The [before-and-after comparison](phase-10.1-comparison.html) uses fictional messages. Open it locally and select an image for the complete view. The application and tests contain no content from the supplied recording or screenshots.

## What changed

| Task | What the reader now does |
| --- | --- |
| Leave a chat | Only Chat has the navigation rail and chat list. Home, the library, Search, Media, Export and Settings use the available width. Resume returns to the open chat. Returning from a tool restores keyboard focus. |
| Read a long chat title | The date has reserved space. The title and filename each shorten with an ellipsis, with full text available by hovering. The reader title opens details. |
| Find yourself | Tap the chat title or **Which participant are you?** and enter a name, a local label or phone digits. **This is me** changes alignment. Clearing the query restores the list. |
| Recognize controls | The interface uses the Font Awesome Free Solid webfont, bundled locally. The site icon and dropdown chevrons are PNGs made from Font Awesome artwork. The home illustration, audio waveform, charts and exported SVG documents are separate graphics. Native browser controls retain their platform appearance. |
| Open a large ZIP | The initial limit is 2,147,483,648 bytes. Large archives remain file-backed. The reader inspects headers and reads the requested content as needed. |
| Understand a wait | The opening status arrives before the application module. Route feedback follows the next paint, with a short grace period to avoid a flash. Storage, imports, search counts, attachment reads and exports show task-specific feedback. No device profiling, speed test or artificial wait is involved. |
| Identify a clickable action | Enabled actions use the hand cursor. Text fields keep the text cursor. Disabled controls keep their disabled state. |
| View Home | The header and hero together use one dynamic viewport. The guide and FAQs remain below the fold. On unusually small or zoomed screens the content can scroll to keep every action reachable. |

## How the design was checked

The recording showed an open conversation followed by a return to Home. The previous layout checked whether a session existed and kept a second navigation system mounted. The new layout checks the active screen. In the list, a grid track could grow to the width of its content, pushing the date beyond the clipped edge. The text track can now shrink independently.

These checks used the supplied observations, published usability guidance and task walkthroughs with synthetic exports. They did not include interviews or a recruited user study. The synthetic group contained 78 unique participants, with the target at position 74. Typing 5550174 reduced the list to one result. The search tolerates spaces, parentheses, dashes, international and local prefixes, and Arabic-Indic and Persian digits. A number absent from the export cannot be recovered. A local prefix can match more than one person, so check the visible number before choosing.

| Measured layout after opening a chat | Phase 10 | Version 10.1 |
| --- | ---: | ---: |
| Long row at 1536 × 729, with 298 px available for text | 506 px | 298 px |
| Lower edge of hero at 360 × 640 | 786 px | 628 px |
| Lower edge of hero at 320 × 568 | 736 px | 556 px |
| Lower edge of hero at 667 × 375 | 836 px | 363 px |

The returning Home view fit at ten viewport sizes ranging from 320 × 568 to 1920 × 1080. A delayed local response exposed the opening status before the script arrived. A fourfold CPU slowdown exercised route feedback. Light and dark checks covered Home, the reader, the participant sheet and a narrow participant sheet. After adjusting dark-mode sender names and the date, the automated checks found no contrast or other WCAG rule violations in those eight states. These checks are limited to the exercised screens and do not certify accessibility.

The design review drew on [W3C guidance on reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [W3C guidance on status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) and [Nielsen Norman Group research on response times](https://www.nngroup.com/articles/response-times-3-important-limits/). They informed the narrow-screen checks, spoken result count and short grace period for loading feedback.

## ZIP boundary and limitations

A separate local test selected a sparse, valid 2 GiB ZIP through the file picker. It had 32 stored padding members and a DEFLATE-compressed TXT transcript at the end. The file passed a separate ZIP CRC check. Chromium, Firefox and WebKit all opened the final message. All three rejected a selected file of 2,147,483,649 bytes before parsing. The largest observed call to Blob.arrayBuffer during the successful import was 65,557 bytes. This measures explicit slice reads in this fixture. It does not measure total memory or the cost of decoding media.

| Limit | Default or scope |
| --- | --- |
| ZIP input | 2 GiB per ZIP. Standard single-disk ZIP32 above 64 MiB, with stored or DEFLATE members and a directory up to 32 MiB. Raw DEFLATE support is required for compressed members. |
| Expanded content | 4 GiB in aggregate, 64 MiB per member and 32 MiB per transcript. Check import review for skipped members. |
| Nested archives | Up to three levels, with a combined memory budget of 256 MiB for nested ZIP buffers. |
| Duplicate detection | Whole-file SHA-256 up to 64 MiB. Larger ZIPs skip this step. |
| Local storage | Saving remains optional and depends on available browser quota. Device memory, browser codecs and selected media still affect playback and export. |

A real 2 GiB photo library can have a different memory profile. This test did not decode 2 GiB of media or exercise a physical low-memory phone. Encrypted, split and ZIP64 archives are outside the large-file reader's supported formats.

## Verification and publication

| Local check | Result |
| --- | --- |
| TypeScript, lint, notices and unit checks | Passed. 406 tests passed. Lint reported non-blocking warnings, including sequential reads and UI actions. |
| Opt-in performance checks | All four passed, including the 250,000-record import. Raw results are included with the full source. |
| Main browser run | All 340 tests passed across mobile Chromium, mobile WebKit, desktop Chromium, Firefox and WebKit. This run preceded the final color, prefix-matching and Home copy changes. |
| Final project-path build | All 68 Chromium tests passed at /whatsapp-export-reconstructor/. The independently rebuilt Pages distribution matched byte for byte. |
| Final cross-browser checks | All 45 additional checks passed across the five profiles using the built release. They covered the new layouts, participant lookup, navigation, focus, search, storage, offline reopening, source downloads and phone styles. |
| Offline comparison | All twelve screenshots opened at desktop and phone widths with no external requests. |

The previous desktop WebKit regression covering an offline TXT and JPEG, followed by reopening only the transcript, passed again. No tests were disabled and no retries were added. Browser profiles emulate mobile layouts. They are not physical devices.

The builds retain the MIT credit for WhatsApp Export Reconstructor contributors and [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) for support with invented examples. The configured target is [GitHub Pages](https://stackiid.github.io/whatsapp-export-reconstructor/). No changes were pushed or published. The existing release workflow still requires approval of the exact main revision. The release ZIP includes the deployment guide and the workflow files.
