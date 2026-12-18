# Export formats and sharing

Open **Export** to choose a format and range. **Review** jumps to the record count, attachment policy and omissions for each chat. Use **Preview selected records** to browse 25 rows at a time or enter a page number. Original record numbers can have gaps after filtering. **Preview layout** builds all pages for SVG, PNG or Image PDF. Changing the options clears the previous layout and download report.

## Choosing records

- **All records** means everything in the imported transcript, including any gaps already present in the original export.
- **Dates** uses confirmed calendar dates as written in the transcript. **By month** saves one calendar month per download and puts undated or uncertain records in a separate group. The month list shows counts before system events are filtered. Check the final count under **Review**.
- **People** selects senders in one conversation. **Marked** combines pins, favorites and bookmarks without duplicates. **Selected** uses the individual records currently selected in each chat. **All search results** uses the last completed search, including later pages.
- All ranges preserve the source order. The system event switch applies to every range. With several chats, remove any chat with zero selected records or choose a wider range.
- **Include other chats in a ZIP** creates a separate folder for each chat. No message histories are merged. If people have the same display name in different chats, they remain separate.

## Choosing a format

| Format | Contents and limits |
| --- | --- |
| TXT | Selectable text with sender, raw timestamp, line breaks, day headings and attachment markers. |
| HTML | One offline document with escaped text and inline styles. Each allowed attachment up to and including 12 MiB can be embedded. **Files left out of this HTML** lists oversized files. See the review for other exclusions. |
| JSON | Schema v3 with source positions, timestamps, participants and attachment references. Import totals describe the source. The messages and participant counts describe the selection. See the [schema](export-schema.md). |
| CSV | One row per record. UTF-8 with BOM, CRLF and quoted multiline fields. Formula-like cells receive a leading apostrophe. Use JSON to preserve those strings verbatim. |
| SVG | Vector text, bubbles and optional photos in a paginated layout. The viewer supplies its own fonts. Long messages can continue on later pages. |
| PNG | The SVG layout rendered at 1× to 4×. Multiple PNG or SVG pages arrive in a ZIP with numbered page files and a manifest. |
| Image PDF | Direct PDF with one JPEG per page at up to 2×. Text is neither searchable nor selectable. |
| Print / Save as PDF | Selectable text view with attachment references and no original files. The browser controls the final print job. Use a local destination and disable browser headers and footers. |
| ZIP bundle | TXT, JSON, CSV, HTML without embedded media, text and JSON manifests, and permitted originals in `media/`. Multi-chat ZIPs instead contain TXT and JSON per folder and a root manifest. |
| Documentation bundle | Numbered TXT, JSON and CSV transcripts, processing record, processing manifest and allowed original files. The source checksum is included when available unless the sharing preset is active. |

The print view bundles Figtree and Noto Naskh Arabic and uses native emoji fallback. A six-page Chromium print test preserved the visual text, but one reader inserted spaces into an Urdu word and another reordered right-to-left text. **Use HTML or TXT for reliable copying and search.** DOCX remains deferred.

## Sharing a copy

1. For individual messages, use **Message actions → Remove text in redacted exports**. You can also remove text by date and choose attachments to remove. A date rule skips unresolved timestamps.
2. **Share a redacted copy** selects HTML for a single chat, excludes original media, replaces participant names and hides detected phones, email addresses, source and attachment names. Enter one phrase per line for additional removals. The preset and custom phrases apply across included chats. Individual switches belong to the current chat.
3. Use **Preview what changes** to inspect both versions. With multiple chats, change the preview chat to inspect each one. Check the title, header, remaining context and attachment policy before saving. The source stays unchanged.
4. A detected protected value blocks the download. The app checks text and names, including serialized fields, markup attributes, archive paths, and text before conversion to page images. A common word matching a built-in heading can also trigger a block. These rules cannot identify every spelling or inference. They do not inspect images, voices, embedded file metadata, rendered pixels or the browser's final print file.
5. **Download file report** saves the final file name, size, SHA-256 checksum, processing steps and omissions. A checksum identifies exact bytes and cannot establish who wrote the conversation. Treat the report as private too.

## Originals and limits

Manual links and files chosen from the device can be included even if the source transcript said media was omitted. Check **Your links** first. Copied originals keep their bytes and metadata. Media categories restrict copies and embeddings. JSON retains the references. The ZIP reference list maps record and attachment numbers to the copied file, or to null for a missing copy. Several references can point to the same file.

PNG and Image PDF reject selections above 30,000 records. Memory can run out much earlier depending on the device, image count and scale. Start at 1× and export one month at a time. **Cancel** stops a pending download at the next processing checkpoint. A long synchronous step or ZIP compression can delay it. Once a file has reached your browser, manage it in the browser's downloads.
