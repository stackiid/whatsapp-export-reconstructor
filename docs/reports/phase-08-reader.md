# WhatsApp Export Reconstructor · Phase 8

**Phone reader · 16 December 2026 · Ready for review**

The reader opens at the newest record. In the 360 px direct-chat example, the new layout shows 12 complete messages where Phase 7 showed six. The source, theme, message text size and final visible message are the same. The reader remains local and read-only.

## Try the reader

1. Tap the conversation title and choose **This is me**. Until you choose a participant, every message stays on the left. You can change or remove the choice.
2. Open **Conversation options** to try Automatic, Android, iPhone or Modern with System, Light or Dark. Automatic follows the viewing device where recognizable and uses neutral styling elsewhere. A different presentation never changes how dates or files are interpreted.
3. Toggle **View original text** to see the markers behind bold, italic, strikethrough and monospace. Ambiguous pairs stay literal. Highlighted search results show the original text so highlights line up. URLs stay inert. Explicit deletion notices have a separate treatment from missing files.
4. Hold a message to begin selection, or open its action menu. Copy in transcript order with or without sender and time, inspect the original lines, bookmark a message or export the selection. The bottom bar provides **Search**, **Jump**, **Saved**, **Export** and **Settings**. **Latest** appears away from the end.
5. Open a photo and swipe or pinch. Arrows, zoom controls and a reset button provide alternatives. Videos can play inline. Voice notes have a seek bar and 1×, 1.5× and 2× controls. Waveforms use decoded audio only. For unsupported playback, the original linked file remains downloadable.

## Visual review

Open the included offline comparison in a browser. Choose a chat, phone profile and theme, then select an image to enlarge it. The 16 pairs cover direct, group, photo and mixed Urdu/English chats. They use synthetic files and original test illustrations. Both columns show versions of this independent project.

| Profile | Text | Top bar, Phase 7 → 8 | Direct chat area, Phase 7 → 8 | Widest direct bubble, Phase 7 → 8 |
| --- | ---: | ---: | ---: | ---: |
| Android, 360 × 800 | 16 px | 60 → 57 px | 621 → 684 px | 275 → 279 px |
| iPhone, 390 × 844 | 17 px | 60 → 53 px | 665 → 732 px | 299 → 297 px |

Phase 7 used a display-only override to match Phase 8’s text size. Measurements are in CSS pixels and rounded. The earlier header measurement excludes its outer border. The current one includes it. The direct-chat measurements are for the light theme. Full measurements for both themes are in the ZIP.

- **Spacing and tails.** Consecutive messages from one sender form a group within five minutes on the same resolved day. System events and uncertain times break the group. Android places the tail at the beginning and iPhone at the end. The group sample showed nine complete messages on Android and ten on iPhone, up from six and seven.
- **Wrapping and captions.** Short messages share their final line with the time. Longer text wraps, with the time moving below when necessary. In the photo sample, captions stayed with their pictures. Long URLs and mixed-direction text stayed inside the reader.
- **Archive controls.** Day chips reserve their own space when pinned. The action bar replaces two rows of navigation. There is no composer, online status or invented delivery history. The two existing HTML export templates are unchanged.

## Measured performance

Chromium 158.0.8127.0, Pixel 7 emulation on Linux, synthetic TXT files, no CPU throttling. Import is one observed run per size. The other columns show the 95th percentile of 20 operations each. Jumps alternate between the first and latest records, including opening the Jump sheet.

| Records | Open | Jump | First results | Full result count | Peak mounted rows |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 243 ms | 87 ms | 168 ms | 168 ms | 96 |
| 10,000 | 363 ms | 117 ms | 146 ms | 146 ms | 96 |
| 100,000 | 2,478 ms | 114 ms | 128 ms | 212 ms | 96 |

The 100,000-record run measured 6 ms at the 95th percentile for cancelling search. The browser measurement recorded zero network requests after initial load. Phone hardware, available memory, media and codecs can change these results.

## Verification and limits

- **Build.** Node 22.24.0 and npm 10.9.11. The downloadable snapshot contained 132 verified project files. A fresh install, type checking, unit tests, license notices, production build and static checks succeeded. Its build matched the project output byte for byte. Lint reported 168 warnings and zero errors, including sequential browser actions in tests.
- **Tests.** 390 standard tests passed. Four opt-in performance tests ran separately, including parsing 250,000 records, nested ZIPs and 2,000 media files. All 59 Chromium tests passed at the project path. The targeted root-path runs covered 45 cases across desktop Chromium, Firefox and WebKit, plus emulated Pixel 7 and iPhone 13.
- **Interaction.** Tests covered 320, 360, 390 and 430 px widths, landscape, reduced motion, 200% root text, a simulated keyboard viewport, explicit alignment, original-text switching, selections, marks and restoring the visible row after search and media. The tests compared record IDs and body text across styles. A separate Chromium check played an inline video, checked cleanup on navigation and verified transparent WebP pixels. The offline comparison passed 32 layout checks and 64 enlargement and dismissal checks.
- **Issues corrected.** The first pass exposed an incorrectly placed outgoing tail, message-menu overflow and image loading that could shift the visible records. The reader now reserves photo space as previews load and release. Browser tests also exercise failed video playback and the retained download separately.
- **Remaining evidence.** No matching permission-cleared captures of the native apps were available. This comparison measures Phase 7 against Phase 8. Physical Android and iPhone testing, real keyboard behavior, audio output and native visual parity remain unverified. Waveforms are optional for clips up to two minutes and four MiB. A silent clip produces no artificial bars.
- **Release.** The ZIP includes 183 files with application code, tests, unchanged dependencies and workflows, documentation, the offline comparison and measurement data. The production domain still needs to be set in robots.txt and sitemap.xml. The separate release check flags both placeholders. Nothing was published.

**Next approval** covers Phase 9, the responsive desktop and tablet workspace and the full reading, search and export journey.
