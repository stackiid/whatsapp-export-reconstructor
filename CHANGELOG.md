# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 10.6.0 · 23 December 2026

### Launch and navigation

- Keep the home header visible through the footer on phones and desktops. Scroll section links past the header and preserve keyboard focus.
- Add route-specific titles and descriptions, a multi-column footer, developer links, a contact page and a written permissions guide. Expand privacy and terms and retain the MIT notice.
- Add contact validation, spam filtering, duplicate-send protection, offline feedback and a direct email option. Failed submissions keep the draft while the form stays open.
- Add an optional site count with a reversible preference. Count a consenting home page load once. Keep chat processing independent of this choice.

### Export checks and hosting

- Verify real PNG downloads for Phone screenshot and Web screenshot at 3×, selection changes, previews and multi-page output. Keep export content on the device.
- Provide separate verified builds for Netlify, GitHub Pages and Vercel. Include hosting configuration, deployment workflows, HTTPS handling, a fallback page and a compressed social preview.
- Test navigation at narrow widths, consent withdrawal, contact payloads, the offline import path and aggregate counting. Use synthetic data for release checks.

## 10.5.0 · 21 December 2026

### Reader and review

- Restyled checkboxes, radio choices, switches, date inputs and the scale slider. The partial-history selection now highlights its entire row.
- Added arrow, Home and End navigation within segmented groups, keyboard focus indicators and forced-colors support.
- Reused search highlights while counting large result sets and limited intermediate repaints.
- Added a permission notice to the footer and license screen with the MIT grant and separate guidance for private content.

### Exports

- Added Phone and Web screenshot presets at 3×. Both preserve selection and sharing rules. The chat layout uses a compact header, sender grouping, date labels, fitted images and sticker timestamps.
- Added optional still frames and short audio waveforms for eligible media, with local decoding and a reference fallback.
- Increased Image PDF output to 4×. Fixed the difference between JPEG pixel dimensions and page dimensions in points. Reused the vector layout at the requested pixel grid.
- Updated HTML and print layouts, TXT selection context, JSON source boundaries, CSV text handling, visual manifests and file reports.

### Maintenance

- Consolidated documentation into six root documents and fourteen guides. Removed old comparison outputs and measurement dumps. Kept the blank device comparison tool and reproducible measurement scripts.
- Renamed public notices to `THIRD_PARTY_NOTICES.txt`. Distribution inspection now compares that file byte for byte with the generated notices.
- Standardized dash punctuation in source and documentation. The parser continues to recognize older Unicode separators in imported content.

## 10.4.0 · 21 December 2026

- Fit photo and video bubbles to decoded proportions. Keep captions inside the frame width and place the time over a shaded edge on plain media.
- Show an early video frame in the conversation with playback, viewer and original download controls. Keep a download available for undecodable media.
- Show transparent stickers at a consistent phone-relative size with a separate timestamp.
- Play voice notes and audio inside chat with seeking, speed, elapsed time, a locally decoded waveform where available and a larger player.

## 10.3.0 · 20 December 2026

- Add a fictional chat tour, an offline check, local data controls, guidance for sharing and eight animated FAQs.
- Fade in pages, smooth theme changes, and animate both opening and closing for dialogs and panels. Respect reduced motion throughout.
- Make the latest-message arrow smaller and its scroll interruptible.
- Open recognized links, email addresses and international numbers from a message or the Links view with no automatic previews.
- Remove source downloads from the interface and public build. The separate release ZIP includes the full project.

## 10.2.0 · 20 December 2026

- Restore the project mark, refine theme and navigation controls, and use a floating double chevron in the reader.
- Introduce themed selection menus and slimmer buttons.

## 10.1.0 · 19 December 2026

### Reader and import improvements

- Show the chat rail and list only in Chat. Restore focus to the tool that opened Search, Media or Export. Keep Settings accessible from the conversation library.
- Keep the header and Home hero in one dynamic viewport. Preserve import, resume, guide and storage controls.
- Reserve space for dates in chat rows and shorten long titles and filenames with an ellipsis.
- Find a participant using a name, local label or formatted phone digits. The filter stays visible as the list scrolls.
- Use a local Font Awesome Free Solid webfont for controls and improve dark-mode sender and date contrast.
- Tie startup, screen changes and work indicators to loading, rendering and task state. Use hand cursors for available actions.
- Open standard ZIPs up to 2 GiB by default. Read large archives by file range and verify full member lengths and CRC. Retain per-file, text, nesting, traversal and expansion safeguards.

## 1.0.0-rc.1 · 16 December 2026

### Phase 10 · GitHub Pages release candidate

- Set the verified project path and GitHub Issues destination. Added a public share image, exact metadata, scope checks and recovery from missing nested paths.
- Updated the reader’s privacy, terms, attribution and license views. Added contribution and privacy reporting guidance and issue templates.
- Fixed a WebKit navigation race in the offline TXT and JPEG test. Failure handling for structurally truncated MP4 previews preserves original downloads.
- Added per-browser validation, short-lived synthetic failure context and strict checks on public files. Deployment requires the approved main revision and the configured Pages URL.
- Updated Vite and esbuild in the development toolchain. Kept the existing runtime dependency set and verified distribution notices.
- Public launch and physical-device checks are pending. See the [release checklist](docs/RELEASE_CHECKLIST.md).

## Earlier development phases

### Phase 9 · 16 December 2026

- Added a responsive chat list and navigation rail. Larger windows keep search, attachments and export beside the conversation.
- Added filters for groups, marks and linked files, archive names, optional last-message previews and a local resume marker.
- Added keyboard navigation and anonymous browser history entries. Back closes the top sheet and returns through search results.
- Preserved reading position, selection, search filters and panel scroll when browsing. Improved focus return, actionable labels and the clear-search control.
- Added browser coverage and an offline gallery measurement for 2,000 synthetic image files.

### Phase 8 · 16 December 2026

- Choose a phone reading style independently of the export source. Follow the system theme or select a fixed one.
- Open at the latest record and return to saved reading positions. Group neighboring bubbles, keep the current date visible and fit times alongside short messages.
- Switch between formatted and original text. Select records by holding a message or using its action menu. Copy in source order, save a bookmark or export the selection.
- Swipe between photos, pinch to zoom, play video in place and change voice-note speed. Audio previews use real decoded samples when available.
- Compare both phone profiles and both themes with the same synthetic chats in the offline review.

### Phase 7 · 16 December 2026

- Start an import from the phone homepage with one tap. Follow the Android, iPhone and Web guides, browse privacy information or download the source.
- Read a single chat directly. Review the selected transcript and compare uncertain dates before viewing the archive inventory.
- Find a chat in a batch, reveal or hide last-message previews, and reach failed imports without losing completed chats.
- Keep Cancel on screen during import, offer recovery instructions and return to the failure after adjusting limits.
- Inspect open and saved data separately at `#/storage`. Confirm deletion with the original file size and browser storage estimate in view.
- Add browser checks for the first import, reflow, keyboard access, saved data and source downloads, plus a repeatable import and cancellation measurement.

### Phase 6 · 15 December 2026

- Review the full selection and every layout page. Save marked records, full search results, a chosen month or separate per-chat transcripts in one ZIP.
- Add a sharing preset with media off, custom phrase removal and before-and-after review. Block detected protected values in generated text, file names and archive entries.
- Show attachment omissions in advance, list each oversized HTML file, map ZIP attachments to records and offer a downloadable SHA-256 file report.
- Add a text print view with local Arabic and Latin fonts. Label the direct PDF as Image PDF and keep HTML and TXT available for reliable text selection.
- Keep long text across page breaks, cancel before download and count only selected removals in documentation.

### Phase 5 · 15 December 2026

- Jump directly to a record, a mark or an active day. Keep the same row and offset as the reader window moves, the viewport changes or nearby images load.
- Count all matches across chats, cancel and restart, browse pages of 50 and select one page or the full set. Restore focus and scroll position on returning from a message.
- Add a filename filter and preserve whole accented characters, combined emoji and right-to-left text in highlights.
- Keep alignment, optional labels, selections and redaction choices separate for each chat. Retain original names in downloads.
- Open dates from the calendar, show uncertain dates and partial histories separately, and locate links or documents without fetching web previews.

### Phase 4 · 15 December 2026

- Scope media matching to the source archive, nested ZIP and transcript folder. Show equal-name candidates for review even when their sizes match.
- Distinguish an omission marker from a named missing file. Count unresolved candidates separately from unused files.
- Compare thumbnails, choose a file from the current export or from the device, and undo a link. Keep the original source and record manual choices in exports.
- Limit concurrent preview work, release unused URLs and stop playback when the viewer closes. Offer original bytes when a preview fails.
- Write schema 3 and include a counts-only diagnostic download in Media.

### Phase 3 · 15 December 2026

- Inspect original lines for messages and events, read unparsed text and compare uncertain dates in Import review.
- Preserve blank lines, captions and multilingual continuations. Identify explicit edit and deletion markers without inventing missing content.
- Leave export origin and history coverage unknown by default. Apply corrections to one entry and persist them with its saved source.
- Write schema 2. Hold earlier marks with missing or changed line ranges until reviewed.

### Phase 2 · 14 December 2026

- Open ZIP and TXT exports together. Choose loose companion files for one transcript, cancel individual imports and retry failed inputs.
- Check size before hashing, reuse source bytes, bound ZIP reads and yield during parsing, matching and indexing.
- Save or replace one source explicitly. Opening another file preserves the saved copy. Removal failures keep the original session available.

### Phase 1 · 14 December 2026

- Restored the locked build and checks, including strict test type checking, distribution asset validation and generated dependency notices.
- Fixed archive ownership, failed import cleanup, storage deletion and unknown routes. Removed the desktop shortcut that obscured export controls. Clearing remains available in Settings.
- Added production browser checks and timings at the root and a project path. Split automatic validation from manual publication.

### Earlier changes
- Presentation-only redesign with a WhatsApp-inspired design system (see `docs/UI_DESIGN_SYSTEM.md`): new palette tokens, Figtree typeface (bundled), Font Awesome icons, pill controls, restyled navigation, dialogs, toasts, landing screen and reader. `src/core` and `src/store.ts` are unchanged.
- Consistency pass: one type scale (12/14/16/20 instead of 34 sizes), one icon scale, one weight for emphasis, one container width, one fill colour (WhatsApp Green) for every filled control, banded landing layout (canvas / deep teal / mint), light-weight headings.
- `scripts/verify-dist.mjs`: allow-listed the inert `fontawesome.com` licence-banner URL that ships inside Font Awesome Free.

### Added
- `tests/unit/design-consistency.test.ts` guarding the scales above.
- Dependencies: `@fontsource-variable/figtree`, `@fortawesome/fontawesome-svg-core`, `@fortawesome/free-solid-svg-icons`, `@fortawesome/react-fontawesome`. Run `npm install` once to refresh `package-lock.json`.

## [0.4.0] - unreleased

Delivery state: Phases 1-4 scope implemented, Phase 5 partially complete
(unit + integration suites run; Playwright E2E written but not executed in this
environment), Phase 6 documentation and static-host assets in place.

### Added (improvement Phase 3: documentation, adapters, hardening)

- Redaction on a copy (participant names, phone numbers, emails, chosen records, date range,
  chosen attachments, source file names) with a before/after preview, replacement of hash-derived
  ids by sequence ids, and a re-scan of the generated output that refuses the download if a
  protected value remains.
- Documentation bundle: numbered transcript (TXT, JSON, CSV), processing record and
  `processing-manifest.json` with the source archive SHA-256, parser and schema versions,
  selection, redaction counts, transformation history and SHA-256 of every file. Neutral wording.
- Adapter registration now requires an eleven-item review record; only verified adapters are
  described as supported; selection is deterministic regardless of entry order.
- `scripts/verify-dist.mjs` (`npm run verify:dist`), a subpath Playwright config and a
  network-contract e2e spec (written, not run).
- Opt-in benchmark suite and [measurement instructions](docs/PERFORMANCE.md).
- Security, accessibility, compatibility and release-checklist documents.

### Fixed

- Parsing was quadratic on long lines: one 200 KB message took 34 s. Attachment patterns are
  bounded; they also now accept non-ASCII file names.
- HTML or script bytes behind a media extension were listed as media; they are flagged and not rendered.
- A character that XML 1.0 forbids in a message made the whole SVG export unreadable.
- Removing the last archive with persistence on left the stored copy in IndexedDB; a storage
  transaction abort could hang `clearStored`.
- Colour contrast below 4.5:1 for hint text, success and warning text, and message timestamps;
  the file input had no accessible name; icon buttons raised to 44 px.
- Redaction at 100,000 records took 8.2 s and re-ran on every keystroke; now 1.9 s and cached.
- Export file names, ZIP media names and `download` attributes pass through `safeDownloadName`.

### Added (improvement Phase 2: workspace, search, analytics, export)

- Library: sort by name, import date, message count or platform; filter by
  platform, archive health and text; group by archive; import date, last opened,
  media count and archive health on every row; storage-usage line in Settings.
- Reader: per-message actions (pin, favorite, bookmark, copy text, copy with
  sender and time, copy local reference, select for export), a marked-messages
  list, First/Latest jumps, search-match highlighting after jumping from a result,
  and an opt-in "resume reading" position.
- Search: all-conversations scope, result snippets with correct highlighting,
  attachment-state filters (missing, ambiguous, unsupported), export of the
  current results, and opt-in clearable search history.
- Analytics screen: overview, participants, month/weekday/hour charts, daily
  calendar, media status, group activity, each with a table alternative and
  explicit limits. TXT and JSON downloads.
- Export: CSV; media-category selection; custom title and header; page-number
  toggle; export summary; ZIP bundle now includes CSV and a `manifest.json`
  with SHA-256 values; raster exports above 30,000 records are refused up front.

### Fixed

- Search highlights could be offset on messages that begin with invisible
  direction marks, accented letters or ligatures. Offsets are now computed on the
  original text.
- Ordinary text from a named sender that ended like a group event
  ("Bob: I think she left", "Bob: I added Carol") was classified as a system event
  and lost its sender. Only lines whose sender field itself reads like an event, or
  that have no confident sender, are classified as system events.

### Added (improvement Phase 1: foundation and archive intelligence)

- Multi-archive sessions: several ZIPs can be imported in one batch or appended
  to a running session. Entry ids, conversation ids and the resource registry
  are scoped per archive, so identical file paths in two archives never collide.
  One failing or cancelled archive does not discard the others.
- SHA-256 of every archive (Web Crypto, local). Identical archives are skipped
  with a notice before any inspection work is spent on them.
- Probable duplicate-file detection inside an archive (same size + ZIP CRC-32).
- Archive Health Report (JSON and text) per archive, including failed ones:
  status, hashes, entry/nesting/size counts, per-file extraction status, safety
  flags and violations, media match counts, duplicates and diagnostics. It never
  contains message bodies.
- Platform adapter contract and registry (`core/adapters`). WhatsApp is the only
  registered adapter; the pipeline no longer contains WhatsApp-specific scoring
  or parsing calls.
- Platform-neutral domain aliases and an explicit schema migration entry point
  (`core/domain`). Schema v1 is unchanged, so existing exports stay valid.
- Remove-one-archive action that releases only that archive's resources.

### Added

- Safe ZIP inspection: entry inventory, nested archive discovery to a bounded
  depth, header-only signature sniffing, per-file / total / ratio / entry-count
  limits, path traversal rejection, duplicate-name detection.
- File identification by magic bytes (JPEG, PNG, GIF, WEBP, ISO-BMFF/MP4, Ogg,
  MP3, WAV, PDF, ZIP, Gzip, compound files, vCard, SVG) with extension fallback
  reported as unverified.
- Text decoding with BOM detection, strict UTF-8, windows-1252 and UTF-16
  fallbacks; every decision records evidence and lossy decoding is reported.
- Staged parser: boundary tokenizer, continuation handling, timestamp
  resolution with ambiguity detection, sender extraction, system- and
  group-event classification with actor names, attachment reference extraction
  (`<attached: …>`, `… (file attached)`, bare filenames, `… omitted`).
- Format detection with confidence and machine-readable evidence for platform,
  clock and date convention; manual per-file overrides with re-parse.
- Evidence-based media association producing matched / missing / ambiguous /
  unsupported statuses plus an unreferenced-file list.
- Lazy media resource registry with object-URL caching and revocation.
- Search index with Unicode folding, quoted phrases, filename search, filters
  by participant, date range, type and media state, plus day buckets for date
  navigation.
- Conversation workspace: faithful and modern presentations, light and dark
  themes, group sender labels with a fixed accessible accent palette, date
  separators, system chips, progressive rendering, per-message diagnostics,
  selection mode.
- Media viewer with zoom, pan, keyboard navigation, download of the original
  file and jump back to the source message.
- Gallery with category tabs, missing references and unreferenced archive files.
- Export engine with a dedicated layout renderer: paginated SVG, PNG at 1-4x
  scale, paginated raster PDF, self-contained HTML, JSON (schema v1), TXT and a
  ZIP bundle carrying the original media bytes; preview rendered by the same
  engine; progress and cancellation.
- Settings: theme, presentation, storage mode, alignment choice, archive safety
  limits, live resource counters, session clearing, diagnostics log.
- Privacy policy, terms and about screens written from actual behavior, with
  maintainer details flagged as placeholders.
- Static-host assets: robots.txt, sitemap.xml, manifest, 404 page, SVG icon and
  social preview; fonts self-hosted and inlined.
- Test suite: 69 unit and integration tests over the core engine, including a
  generated ZIP fixture with nested archive, unsafe path and real signatures.

### Known limitations

See `docs/TESTING.md`.


## Audit-driven remediation (2026-11-28)

- Removed the generic messaging-platform adapter registry. WhatsApp recognition and parsing now use a focused WhatsApp-only module.
- Added stable archive-to-file, per-archive inventory and timing state, archive-scoped re-parse overrides, and archive-aware IndexedDB records.
- Lowered whole-buffer SHA-256 hashing to 64 MiB. Larger archives can still be inspected within the archive limit, but are not hash-deduplicated.
- Duplicate media basenames now remain explicitly ambiguous unless a path-bearing reference uniquely identifies an entry.
- Removed missing self-hosted font references and use local system font stacks.
- Added Vite project-subpath configuration and a GitHub Pages artifact deployment workflow.
- Automated checks and browser verification remain subject to execution in an environment with dependencies and Playwright browsers installed.
