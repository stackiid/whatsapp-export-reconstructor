# Export formats

Every format is produced by a dedicated renderer that reads the normalized
`ChatDocument`. None of them screenshots the visible viewport, so output does not
depend on scroll position, viewport size or which messages happen to be loaded.

Shared options: range (everything / date range / participants / selected
messages, which is also how "search results" are exported), include media,
media categories (images, videos, audio, documents, stickers, other), include
system events, custom title, custom report header (plain text), page numbers
(paged layouts), appearance (faithful or modern), theme (light or dark), and
the alignment choice ("this participant is me"). The export screen shows an
export summary (selection, counts, observed date range, media policy) before
anything is written. The same summary is stored in the ZIP bundle.

| Format | Kind | What you get | Limitations |
| --- | --- | --- | --- |
| **SVG** | Vector | Paginated pages with real `<text>` nodes, bubbles, sender labels, date chips, system chips, drawn attachment glyphs, and embedded photos as data URIs | Photos stay raster because their source is raster. An SVG opened outside the app uses the viewer device’s system sans-serif stack. Multiple pages are delivered as a ZIP of `…-page-001.svg` files |
| **PNG** | Raster | The same layout rasterized at 1×–4× scale | Text cannot be zoomed infinitely; use SVG for that. Multiple pages are delivered as a ZIP of `page-001.png` files. Rasterization happens through `canvas.toBlob`, so it needs a browser with canvas support |
| **PDF** | Paginated | One PDF page per layout page, sized from the page preset (A4, Letter, phone, wide) | Pages are embedded as JPEG (`DCTDecode`) images, so **text is not selectable** in this build. Scale is capped at 2× to keep files openable. A text-layer PDF requires font embedding, which is tracked as a known limitation |
| **HTML** | Document | Single self-contained file: inline CSS, faithful or modern palette, day separators, bubbles, system chips, attachment status, playable media | Media is embedded as data URIs and capped at 12 MB per file; skipped files are listed in the footer and in the result summary. All imported text is escaped, so nothing from the archive can become markup |
| **JSON** | Data | Schema v3 with a generator note, conversation metadata, participants, detection with evidence, import summary, and every message with `rawTimestamp`, ISO timestamp, precision, sender, type, body, source line range, diagnostics and attachment status | Internal ids are local and are labelled as such. No media bytes are included |
| **CSV** | Table | One row per record with the fixed columns listed in `docs/export-schema.md`, RFC 4180 quoting, CRLF row ends, multiline bodies inside one quoted cell, UTF-8 with a BOM so spreadsheet apps read non-ASCII text | Text cells that begin with `=`, `+`, `-`, `@`, tab or CR get a leading `'` so spreadsheets cannot run them as formulas; that adds one character to those cells, while JSON keeps exact text. Attachment columns list only the selected media categories. No media bytes |
| **TXT** | Text | Header block, day separators, `[raw timestamp] sender: body` lines, multiline bodies preserved, attachment markers with status, legend | Plain text only; no media |
| **ZIP bundle** | Archive | `conversation.txt`, `conversation.json`, `conversation.csv`, `conversation.html`, `manifest.txt` (export summary, detection evidence, diagnostics, file list), `manifest.json` (machine-readable list with SHA-256 and size of every file and every copied media file) and `media/` with the **original, unmodified** attachment bytes, restricted to the selected categories | HTML inside the bundle is generated without embedded media to keep the size down; the `media/` folder carries the real files. Duplicate names inside `media/` get a numeric suffix |

## Limits and what is deliberately not offered

- **Large exports fail early and clearly.** PNG and PDF hold every page image in
  memory, so they refuse selections above 30,000 records and say to narrow the
  range or use TXT, CSV, JSON, HTML or ZIP. The Generate button is disabled and
  the reason is shown before any work starts. Cancellation is still checked
  between records and pages.
- **PDF has no text layer.** A selectable-text PDF needs embedded fonts with
  Unicode mapping. No suitable fully client-side implementation is bundled, and
  rasterized text is not presented as selectable. Use HTML, TXT or CSV for
  selectable text and SVG for vector text.
- **DOCX is not offered.** It would need a validated writer and it could not be
  opened in Word or LibreOffice during this phase, so shipping it would mean
  shipping an unchecked format.
- **HTML never runs imported content.** Message text and filenames are escaped;
  SVG and other active-content attachments are never embedded as live markup; a
  media file that cannot be embedded is listed as skipped in the footer.

## Long conversations

Layout runs in a single pass with pagination:

- a running header repeats the conversation title from page 2 onward
- every page carries a footer with `page N of M`
- a message taller than the remaining space moves to the next page
- a body taller than a whole page is **split** across pages, and the continued
  parts keep the original timestamp plus `(continued)`. Nothing is dropped to
  make pagination work
- text is wrapped by measuring with a canvas 2D context at 96% of the bubble
  width, and unbreakable tokens longer than the bubble are hard-broken, so no
  line can overflow the page

Progress is reported per record during layout, per page during rasterization,
and per file while copying media into a bundle. Cancellation is checked between
records and pages; a cancelled export downloads nothing and keeps nothing.

## Originals are never modified

Media bytes are copied out of the archive unchanged. There is no transcoding, no
recompression, no resizing and no metadata stripping anywhere in the pipeline.
Rasterizing a page for PNG or PDF renders the *layout*, it does not touch the
source files, and the ZIP bundle carries the original bytes.

## Preview

The preview pane calls the same renderer as the download path and rasterizes the
result through an `<img>` element — imported content is never injected as markup.
The preview covers the first 400 selected records and says so; generating the
file renders all of them.

## Attachment provenance

Manual and device links are labelled in reader and export output. The JSON fields distinguish the written reference, chosen file, link method and preview state. The original file bytes go into media-enabled bundles. A user-supplied attachment can therefore be included in a download even when the transcript originally said the media was omitted. Check **Your links** before sharing. Select the attachment for removal to exclude its bytes from a redacted copy.
