# WhatsApp Export Reconstructor

A mobile-first, privacy-first, **frontend-only** reader that reconstructs a WhatsApp chat export (`.zip` or `.txt`) into a navigable conversation: text and multiline messages, system and group events, and media matched to the message that references it.

Everything happens in the browser tab. There is no backend, no upload endpoint, no account, no AI/LLM, no external API and no tracking. Conversation statistics run locally.

> Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.

**Version 10.4.0** · [Source](https://github.com/stackiid/whatsapp-export-reconstructor) · [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues)

The planned [GitHub Pages address](https://stackiid.github.io/whatsapp-export-reconstructor/) requires a separate publication decision. To use this version now, see [Quick start](#quick-start). The full release ZIP includes the [verification report](docs/reports/phase-10.3-experience.md) and [visual comparison](docs/reports/phase-10.3-comparison.html).

Use only invented examples in public issues. Never share a chat, private media, identifying filenames, real screenshots or browser traces. See [Contributing](CONTRIBUTING.md) and [Reporting sensitive issues](SECURITY.md).

---

## What it does

| Area | Behavior |
| --- | --- |
| Import | Open or drop one or more ZIPs and TXTs, including renamed transcripts with recognizable WhatsApp headers. Nested ZIPs are supported. |
| Inspection | Real inventory: entry count, sizes, nesting depth, signatures, duplicate names, safety flags |
| Detection | Clock, calendar order, encoding, media and format evidence. Export origin stays unknown until you identify Android, iPhone or Web. |
| Overrides | Apply export origin, date order and partial-history status to one source entry. Uncertain dates stay out of date filters and totals. |
| Reconstruction | Multiline bodies, sender names, system events, group events with actors, attachment references |
| Media | Photos, GIFs, stickers, voice notes, audio, video and documents. Automatic matching uses a path or a unique filename within the source. |
| Missing media | Omitted, missing and ambiguous items have separate states. A file can remain linked even when its preview is unsupported. |
| Workspace | One view on phones. Wider windows show the list and navigation rail in Chat only. Search, Media and Export have their own pages. |
| Reader | Jump by record number, date or mark. A sliding window of up to 96 messages keeps the top message in place as images load. |
| Search | Search one or all open chats. Combine quoted phrases with sender, date, type, attachment filename and media status. Cancel counting, browse 50 results per page and return to the same match. |
| Views | Automatic, Android, iPhone and Modern reading styles. System, Light and Dark themes are independent of the export format. |
| Gallery | Find links and documents in context without web previews. Compare candidates, link or undo a file, inspect unused files, download originals or save a counts-only summary. |
| Export | Review every selected record, then save TXT, JSON, CSV, HTML, SVG, PNG, Image PDF, ZIP or a documentation bundle. Print a text transcript through the browser. |
| Redaction | Share a redacted copy starts with media off. Preview names, phones, emails, phrases, file names, records, dates and attachments. Detected protected values block downloads. |
| Analytics | Open the first record of a day. Check the imported period, partial histories and uncertain dates. Every chart has a table alternative. |
| Multi-archive | Mixed ZIP and TXT batches, SHA-256 duplicate detection up to 64 MiB when available, health reports, cancellation and retry |
| Storage | Memory by default. Save one original source after confirmation. Opening a different chat leaves that copy unchanged. |
| Limits | 2 GiB default ZIP size, 64 MiB per-entry uncompressed size, 4 GiB total uncompressed size, 32 MiB text file size |

## Moving between conversations

Open multiple files and pick a chat. On a wide screen the list stays on the left. **Groups** uses the conversation type, **Marked** includes chats with a pin, bookmark or favorite, and **With media** includes chats with linked files. The list search matches titles, participants and source filenames. Use the conversation search for message content.

Message excerpts start hidden. **Show previews** displays an excerpt of each final record. **Hide previews** removes these excerpts from the list. Chat names, filenames and the active conversation remain visible. Return to the import screen before sharing a screen that needs to hide the chat itself.

| In the reader | Shortcut |
| --- | --- |
| Find a chat | Ctrl or Command + K |
| Search messages | Ctrl or Command + Shift + F |
| Switch between filtered chats | Alt + Up or Down |
| Next or previous match | F3 or Shift + F3 |
| Close a sheet or return from a panel | Esc |
| Show keyboard shortcuts outside a text field | ? |

The reader menu offers the keyboard guide. Browser Back closes the top sheet first. In-memory history remembers the active chat within the tab. Reloading returns to the import page for a transient chat. If you enabled saving, use the explicit restore control there.

## What it cannot do

- Recover deleted messages, reactions, read receipts, delivery states or original WhatsApp message ids — exports do not contain them.
- Open backups (`.db`, `.crypt14`) or single-message shares.
- Guarantee codec playback: AMR, HEIC and some MP4 profiles have no browser-native decoder. Files remain downloadable, unmodified.
- Certify anything. Hashes identify bytes; they do not show who made a file or that its content is genuine, and nothing here is a statement about legal or institutional acceptability.
- Guarantee that redaction found everything. It removes what you select and what its patterns find; nicknames, misspellings, text in images and media content are not covered.
- Process exports from any messaging service other than WhatsApp. This application intentionally supports WhatsApp exports only.
- Resolve an ambiguous date convention on its own. If no sampled date has a component above 12, day and month are indistinguishable, so the app flags it and asks.

---

## Quick start

```bash
npm ci
npm run dev          # local development server
npm run build        # production build including dist/index.html
npm run preview      # serve the production build
```

The tested toolchain is Node 22.24.0 and npm 10.9.11. With nvm, run `nvm install` and `nvm use` in this folder first. Use a local HTTP preview to test the static app. The production site needs no application server.

## Verification

```bash
npm run check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=2
npm run test:e2e:subpath -- --workers=2
npm run build:pages
npm run verify:pages
npm run test:bench
```

The default build is a local preview. The Pages build reads the public repository and HTTPS address from `release.json` and verifies the distribution. The subpath tests use the same address and path. See [Testing](docs/testing.md) and [Deployment](docs/deployment.md) in the full repository.

## Using it

1. Choose **How to export** on the home page. Select Android, iPhone or Web and follow the three steps. Use a mobile export if you need attachments. A database backup cannot be opened as a chat.
2. Choose **Import WhatsApp Chat** or drop ZIP or TXT files onto the landing page. A renamed TXT needs recognizable timestamp headers. Use **Choose companion files** in the reader to select photos, voice notes and documents together for one transcript. New selections replace its companion set.
   A single chat opens directly. For multiple chats, search by title, participant or file. **Show previews** displays the last record of each chat. **Hide previews** removes the snippets. Each new visit starts with previews hidden. **Sort and filter** also offers file details and grouping by archive.
3. **Cancel this file** stops just the current input in a batch. Use **Retry** on that row or **Try again** on a single failure. Successful chats stay open.
4. Read in source order. Open **Message actions → Original text** to inspect the lines behind a message. **Review transcript** or **Detection & inventory** opens date comparisons and unparsed blocks. Choose a date convention only if known. Mark partial exports and choose **Apply to this transcript**. Use **Settings → Open another ZIP or TXT** to add another source.
5. In **Media → Review**, compare the paths and thumbnails of files with the same name. You can also open **Compare files** from a message. **Choose from device** links a separately saved file. **Your links → Undo link** restores automatic matching. These choices stay in the tab until removal, a reload or replacement of the companion files.
6. **Media → Counts → Download counts only** saves anonymous totals for the current archive. The full health report includes filenames, paths and conversation titles. Check it before sharing.
7. **Save on this device** stores one source in this browser. A ZIP includes its media. A saved TXT reopens by itself, so select its files again after reload. **Replace saved copy** asks for confirmation. **Open saved copy** restores it.
8. **Remove** closes a source and removes its saved copy if it owns the slot. **Delete saved copy** leaves the open conversation in memory. **Settings → Clear all data** closes all chats and deletes local app data. Original files and previous downloads remain untouched.

Choose **Storage** from the home menu, or **Settings → View storage**, to inspect the saved file, open sources and search history. The source size is exact. The browser’s usage estimate covers the entire origin and can include other sites under the same GitHub Pages account. The app does not encrypt stored copies.

The full release ZIP includes the source, documentation, tests and workflows. The public build includes the reader and attribution files.

### Large ZIP archives

The initial ZIP limit is 2,147,483,648 bytes. Files above 64 MiB stay file-backed while the reader inspects their directory and entry headers. It reads transcripts and requested media as needed. Use standard single-disk ZIP32 archives with stored or DEFLATE entries. Large compressed ZIPs require browser support for raw DEFLATE streams. The directory can be up to 32 MiB. Password-protected and multi-volume files are unsupported.

The per-file, transcript, count and expansion limits still apply. A large ZIP can include media that exceeds the per-file limit. Check the import review for skipped items. Large exports, optional storage and previews also depend on available memory and browser quota.

### Reading on a phone

1. Open a chat at its newest record. Choose **Which participant are you?** or tap the title. Search for your name, local label or phone digits, then choose **This is me**. If only a name appears in the export, search by name. Dismiss the prompt to keep everything on the left.
2. Choose **Conversation options** in the top bar to change the style, theme or **View original text**. Automatic uses the device reading the file. These choices stay in this session. A style change never changes the export’s origin, date order or message text.
3. Use **Jump → First message** for the beginning. Scroll up to reveal the round double arrow at the lower right. Click it to jump to the last message. The reader remembers where you left off when you open search or the gallery. On returning to a chat, **Resume reading** takes you to the remembered record when one is available.
4. Press and hold a message or choose **Message actions → Select for export**. Add messages with their selection controls. Copy the selected text with or without its source sender and time, or choose **Export selected**. Review personal details before sharing.
5. Choose **Message actions → Bookmark** and return using **Saved**. Expand **Original text** in the message actions to inspect the transcript lines. The reader also shows literal formatting markers on highlighted matches so the source offsets stay accurate.
6. Tap a photo or sticker to see the whole image. Swipe between items or pinch to zoom. Tap the zoom percentage to reset. Use **Download original** for the unchanged file.
7. For video, press the centre play button to watch in the chat. The upper left button opens the viewer and the upper right downloads the original. While watching inline, use the close button to return to the paused frame.
8. Tap play on a voice message, drag the playhead to seek, or cycle through **1×**, **1.5×** and **2×**. The avatar opens the larger player. A seek bar replaces the waveform for long, silent or unsupported waveform sources. The browser determines which media formats can play. If a preview fails, choose **Download original**.

The bottom bar is read-only. You cannot send messages. Reading styles are separate from the two existing HTML export templates. Android, iPhone and Automatic default to the standard export template. Modern defaults to the Modern export template.

### Finding a message

- Choose **Jump** to enter a record number or pick a day. The calendar uses the source clock. Confirm ambiguous dates in **Review transcript** to include them.
- Search for a phrase in quotes. Choose **Show surrounding messages** and use **Previous** or **Next** to move between matches. **Return to results** restores focus on the current match. The back arrow returns to where you were reading.
- **Select page** and **Select all** replace prior selections in the search scope. Open the export screen from a result, choose other chats to include, then choose **All search results**. The ZIP keeps a separate folder for each chat.
- Open the conversation details to change alignment or assign a local label. Labels appear alongside the original names. Labels, alignment, selection and redaction settings belong to the chat and last only for this session. Marks and reading position can be saved with the source.
- **Media → Links** lists clickable addresses. Choose **View message** to jump to the conversation. Opening a link may contact a third party or launch another app. **Documents** locates files and references, including unresolved ones.

---

## Saving and sharing

1. Choose **Export** and set the range. **Marked** combines pins, bookmarks and favorites. **By month** saves one month at a time. Unconfirmed dates appear separately.
2. Choose **Share a redacted copy** to start with HTML and original media switched off. Enter one custom phrase per line. Mark individual messages for removal in the reader. Check **Preview what changes** for each chat.
3. Choose **Review** to check counts, missing attachments and all selected records. For page formats, **Preview layout** reaches the last page. A cancelled export leaves your source available.
4. After generating a file, **Download file report** saves its checksum, size, history and omissions. Check the final file yourself. Photos, audio, metadata and context may identify people.
5. For reliably selectable text, choose **HTML** or **TXT**. **Image PDF** contains page images. Browser printing can produce selectable text, but right-to-left extraction varies. See [export formats](docs/export-formats.md).

## Project layout

```
src/
  core/            domain layer, no React
    archive.ts     safe ZIP inspection, limits, traversal/ratio guards, lazy header sniffing
    signatures.ts  magic-byte file identification
    decoding.ts    BOM/UTF-8/windows-1252/UTF-16 decoding with evidence
    tokenizer.ts   message-boundary patterns + sender split
    detection.ts   observed header shapes, clock and date evidence
    calendar.ts    possible dates and wall-clock validation
    review.ts      scoped reparse, saved settings and mark reconciliation
    parser.ts      staged WhatsApp reconstruction, system events, attachments, diagnostics
    whatsapp.ts    WhatsApp-only filename recognition and parsing entry point
    associate.ts   source-scoped matching and archive counts
    mediaLinks.ts  session links, undo and counts-only diagnostics
    resources.ts   lazy Blob/object-URL registry with revocation
    search.ts      index, phrase search, filters, day buckets
    source.ts      size preflight, shared source bytes and companion inventory
    importWork.ts  cooperative work slices and cancellation points
    pipeline.ts    stage orchestration, measured progress, cancellation
    storage.ts     optional IndexedDB persistence
    export/        options, serializers (txt/json/html), svg layout, png/pdf/zip writers
  components/      icons (inline SVG), UI primitives, message rendering, media viewer
  screens/         landing, import flow, review, library, conversation, search, gallery, export, settings, legal
  store.ts         session state (zustand)
tests/
  fixtures/        structural samples (labelled; not real user data)
  unit/            core engine suite
  e2e/             Playwright workflow spec
docs/              architecture, parser spec, compatibility, export formats, deployment, testing, reports
public/            robots.txt, manifest, 404, icons, social preview
release.json       approved public addresses for the Pages build
```

## Documentation

- [Phase 10.4 media in chat](docs/reports/phase-10.4-media.md) and [screen comparison](docs/reports/phase-10.4-comparison.html)
- [Phase 10.3 experience](docs/reports/phase-10.3-experience.md) and [screen comparison](docs/reports/phase-10.3-comparison.html)
- [Phase 10.2 interface refinements](docs/reports/phase-10.2-controls.md) and [screen comparison](docs/reports/phase-10.2-comparison.html)
- [Phase 10.1 reader updates](docs/reports/phase-10.1-reader.md) and [screen comparison](docs/reports/phase-10.1-comparison.html)
- [Phase 10 release](docs/reports/phase-10-release.md) and [screen comparison](docs/reports/phase-10-comparison.html)
- [Phase 9 workspace](docs/reports/phase-09-workspace.md) and [screen comparison](docs/reports/phase-09-comparison.html)
- [Phase 8 phone reader](docs/reports/phase-08-reader.md) and [screen comparison](docs/reports/phase-08-comparison.html)
- [Phase 7 mobile website and first import](docs/reports/phase-07-import.md) and [screen comparison](docs/reports/phase-07-comparison.html)
- [Phase 6 exports and sharing](docs/reports/phase-06-export.md) and [screen comparison](docs/reports/phase-06-comparison.html)
- [Phase 5 navigation, search and statistics](docs/reports/phase-05-navigation.md) and [screen comparison](docs/reports/phase-05-comparison.html)
- [Phase 4 media matching and preview tests](docs/reports/phase-04-media.md)
- [Phase 3 transcript verification](docs/reports/phase-03-transcript.md) and [private comparison guide](docs/private-comparison.md)
- [Phase 2 import and storage report](docs/reports/phase-02-import.md)
- [Phase 1 report and regression table](docs/reports/phase-01-baseline.md)
- [November remediation handoff (historical)](docs/reports/remediation-2026-11-28.md)

- [Architecture](docs/architecture.md)
- [Parser specification & compatibility matrix](docs/parser-specification.md)
- [Archive inspection report](docs/reports/archive-inspection-report.md)
- [Export formats](docs/export-formats.md)
- [GitHub Pages deployment and rollback](docs/deployment.md)
- [Testing](docs/testing.md)
- [Capability and compatibility matrix](docs/compatibility.md)
- [WhatsApp format support record](docs/whatsapp-format-support.md)
- [Export schema reference](docs/export-schema.md)
- [Security review](docs/reports/security-review.md), [accessibility review](docs/reports/accessibility.md), [performance measurements](docs/reports/performance.md)
- [Release checklist](docs/release-checklist.md)
- [Earlier phase report and known issues (historical)](docs/reports/phase-report.md)
- Privacy policy and Terms are in the app under Settings.

## Privacy

Chat content stays in tab memory by default. The production browser test turns the network off after loading the page, then imports, searches, examines analytics, previews redaction and downloads CSV. See the report for the exact scope. IndexedDB can store one selected source with its marks and positions. Optional search history covers all open chats, including chats kept in memory. It is off by default. The app does not encrypt browser storage. Anyone with access to the browser profile may read it, and the browser may clear it.

## Bundled assets

The app bundles Figtree Variable and Noto Naskh Arabic under SIL OFL 1.1. Download checksums use `@noble/hashes` under MIT. Font Awesome Free Solid by Fonticons, Inc. is an embedded webfont under SIL OFL 1.1. The independent two-bubble project mark is shared by the site, browser tab and app manifest. Run `npm run brand` to regenerate its PNGs. HTML and SVG exports and the fallback 404 page use system fonts. See [third-party notices](public/THIRD-PARTY-NOTICES.md) for the dependency inventory. After a dependency change, run `npm run notices`, review the result and run `npm run verify:notices`.

## License

MIT — see [LICENSE](LICENSE).
