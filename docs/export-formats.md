# Export formats

Every format is produced by a dedicated renderer that reads the normalized
`ChatDocument`. None of them screenshots the visible viewport, so output does not
depend on scroll position, viewport size or which messages happen to be loaded.

Shared options: range (everything / date range / participants / selected
messages), include media, include system events, appearance (faithful or
modern), theme (light or dark), and the alignment choice ("this participant is
me").

| Format | Kind | What you get | Limitations |
| --- | --- | --- | --- |
| **SVG** | Vector | Paginated pages with real `<text>` nodes, bubbles, sender labels, date chips, system chips, drawn attachment glyphs, and embedded photos as data URIs | Photos stay raster because their source is raster. An SVG opened outside the app cannot load the self-hosted fonts and falls back to Helvetica/Arial. Multiple pages are delivered as a ZIP of `…-page-001.svg` files |
| **PNG** | Raster | The same layout rasterized at 1×–4× scale | Text cannot be zoomed infinitely; use SVG for that. Multiple pages are delivered as a ZIP of `page-001.png` files. Rasterization happens through `canvas.toBlob`, so it needs a browser with canvas support |
| **PDF** | Paginated | One PDF page per layout page, sized from the page preset (A4, Letter, phone, wide) | Pages are embedded as JPEG (`DCTDecode`) images, so **text is not selectable** in this build. Scale is capped at 2× to keep files openable. A text-layer PDF requires font embedding, which is tracked as a known limitation |
| **HTML** | Document | Single self-contained file: inline CSS, faithful or modern palette, day separators, bubbles, system chips, attachment status, playable media | Media is embedded as data URIs and capped at 12 MB per file; skipped files are listed in the footer and in the result summary. All imported text is escaped, so nothing from the archive can become markup |
| **JSON** | Data | Schema v1: generator note, conversation metadata, participants, detection with evidence, import summary, and every message with `rawTimestamp`, ISO timestamp, precision, sender, type, body, source line range, diagnostics and attachment status | Internal ids are local and are labelled as such. No media bytes are included |
| **TXT** | Text | Header block, day separators, `[raw timestamp] sender: body` lines, multiline bodies preserved, attachment markers with status, legend | Plain text only; no media |
| **ZIP bundle** | Archive | `conversation.txt`, `conversation.json`, `conversation.html`, `manifest.txt` (detection evidence + diagnostics + file list) and `media/` with the **original, unmodified** attachment bytes | HTML inside the bundle is generated without embedded media to keep the size down; the `media/` folder carries the real files. Duplicate names inside `media/` get a numeric suffix |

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
