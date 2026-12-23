# Architecture

## Layers

```
Application      src/App.tsx, src/store.ts            routing, theme, session lifecycle
Feature          src/screens/*                        import, review, library, conversation,
                                                      search, gallery, export, settings, legal
Presentation     src/components/*                     primitives, icons, message rows, media viewer
Core domain      src/core/*                           no React import anywhere in this layer
```

The dependency rule is one-directional: screens import core, core never imports
screens or React. That is verified by reading the import graph (`src/core/*`
imports only other core modules plus `jszip` and `@noble/hashes`), and it is what allows the whole
engine to be unit-tested in plain Node.

## Data flow

1. `src/store.ts` opens sources in order. `core/source.ts` checks size before reading and reads larger files in 1 MiB slices. Hashing and decoding share the same byte buffer.
2. `core/archive.ts` inspects ZIPs and nested containers. Direct TXT uses a separate inventory. Its selected companion files belong to that transcript alone.
3. `core/pipeline.ts` coordinates decoding, WhatsApp header recognition, detection, normalization and matching. The store builds the search index before committing resource handles. A failed correction keeps the previous working source.
4. Each source has an inventory, timings and a health report. Totals cover successful imports. Failed attempts retain original File handles for retry until dismissal, return to import or clearing the session.

## Domain model

`ChatDocument` (schema v3) is the single normalized shape read by the UI and by
every export format:

- `participants[]` - id, display name, source name, first-seen sequence, count
- `messages[]` - sequence, `rawTimestamp` (written date and clock), optional `timestampIso`
  and `timestampMs` (wall clock, UTC-normalized for ordering only), precision,
  sender, optional `systemActor`, type, body, attachments, `isSystemEvent`,
  source line range, diagnostics
- `detection` - platform, confidence, evidence, date order, ambiguity flag,
  clock, encoding, boundary pattern id
- `importSummary` - measured counts, timings, diagnostics, unreferenced media

Id prefixes make provenance unambiguous: `p-` participants, `m-` messages,
`a-` attachments, `c-` conversations. They are generated locally by a
deterministic FNV-style hash (`core/archive.ts#stableId`) and are **not**
WhatsApp identifiers; the UI and JSON export say so explicitly.

Timestamps are stored as wall-clock ISO strings without an offset, because an
export carries no timezone. Records stay in source order. Calendar filters use `Date.UTC(...)` as a numeric key without a time-zone conversion. Unresolved timestamps have no calendar key.
Display always renders the stored components rather than re-formatting through
the device locale.

## Archives, identity and WhatsApp parsing

A session holds one or more archives (`ArchiveRecord` in `store.ts`). After size checks, each import attempts SHA-256 over the source bytes. `archiveId` is `a-` plus the full 64-character SHA-256 digest. If hashing is unavailable, the session uses a unique fallback id and duplicate detection is unavailable for that archive.
Entry ids and conversation ids are derived from `archiveId` plus the path, and
`ResourceRegistry` keys its containers by `archiveId|containerPath`, so two
archives that both contain `IMG-0001.jpg` or `_chat.txt` stay independent.
Calling `inspectArchive` without an `archiveId` keeps the legacy ids.

The parser is intentionally WhatsApp-only. `core/whatsapp.ts` recognizes the
supported WhatsApp ZIP text-file naming patterns and invokes the WhatsApp
parser. The viewing device, file name and clock never establish export origin. Owners can identify Android, iPhone or WhatsApp Web and can mark a partial history.

The parser retains decoded lines, unparsed blocks and separators in a session-only weak map keyed by the original document. A redacted copy has no access to these lines. Corrections rebuild just the affected entry from those lines and check each message ID and source range before replacing the document and its index. No second ZIP inspection is needed. An unexpected boundary change keeps the previous document intact.

Saved sources retain their original file. Applied review settings are stored in the same IndexedDB transaction on save, scoped to the source ID and entry path. A later correction updates only the matching saved slot. Each saved mark has its source range checked on restore. Older marks without anchors or with changed boundaries are held for explicit review. The migration of normalized v1 and v2 documents and the v3 fields are documented in [the schema reference](EXPORT_SCHEMA.md).

### Integrity and health

`core/integrity.ts` provides whole-buffer SHA-256 over Web Crypto for files up to 64 MiB. Larger files are not hash-deduplicated. The default archive size limit is 2 GiB. Above 64 MiB, core/largeZip.ts reads the directory and local headers through Blob slices, streaming compressed members on demand. Full member reads verify declared size and CRC. Only the needed prefix is retained during media checks. A hash identifies bytes; it
does not prove authorship, authenticity or admissibility. `core/health.ts` builds
the Archive Health Report from inventory metadata and measured counts. Duplicate
files are "probable": same uncompressed size and same CRC-32 from the ZIP
directory, which is not collision resistant. Nothing is merged or deleted
automatically.

### Saving one source

`saveOnDevice` makes the first save or a confirmed replacement. The IndexedDB transaction compares the saved identity with the expected identity, then writes the original file, scoped marks, optional history and preference together. A quota failure leaves the old copy intact. Background writes verify the owning source ID. Only the saved source retains positions and marks on reload. Search history is a separate opt-in across all open chats. Deleting the saved copy clears its saved state.

Opening, selecting and re-parsing never write a new file to the saved slot. A saved ZIP includes its original files. A saved TXT excludes loose companions. Those File references remain in tab memory.

## Workspace, search and analytics

- `core/search.ts` indexes message positions, calendar dates, day boundaries, participants, attachments and web addresses during import. A date that recurs later in the source has one count and keeps its earliest position. The transcript and Media → Links share address recognition in `core/links.ts`. The reader requests no previews. A user can follow a web address or open an email or phone handler. The original message text and exported data stay unchanged.
- `countMatches` scans conversations in import order, yielding after the first page and periodically thereafter. Aborting a task discards its partial set. A result retains the conversation ID, message ID and sequence. Memory grows with the number of matches. Only the visible page needs snippets and highlight ranges. Folding maps matches back to graphemes in the original text.
- `core/workspace.ts` bounds the reader slice at 96 messages. `screens/useReaderWindow.ts` measures the first visible row and its offset. A resize observer compensates for layout changes. The store keeps separate positions for ordinary reading, a search preview and the result list. Exact pixel positions last for the session.
- `core/marks.ts` indexes pins, favorites and bookmarks per conversation. An opted-in saved source can keep its marks and reading message ID. Alignment, display labels, selections and redaction settings stay in memory, keyed by conversation. Searches and downloads use original names unless export redaction is applied.
- `core/analytics.ts` counts imported records, separates participant identities by chat and excludes unresolved dates from time buckets. Each chart has a table. The calendar opens the first record of the date in source order. Across chats it uses the first matching conversation in the current list.
- `core/searchHistory.ts` keeps a bounded, deduplicated history after the user enables **Remember my searches**. Users can clear it at any time.

## Export pipeline

`ExportScreen.tsx` resolves marks and search hits to IDs within each conversation. `core/export/prepare.ts` selects in source order and applies any redaction to a copy. Name matching retains the full participant dictionary to catch references to absent senders. A subset exposes its own speakers and observed date bounds while keeping the source record total in the import summary.

`ExportReview.tsx` and `core/export/output.ts` share these prepared records and the file policy from `core/export/review.ts`. A changed selection clears the previous preview and receipt. The layout renderer supplies SVG, PNG and the image PDF. The print view uses escaped React text nodes and a separate print stylesheet. Its browser-generated output is outside the app.

For a redacted copy, checks cover the fields before layout and the generated text and names, including decoded markup attributes and reopened ZIP entries. A match prevents download. Binary media and rendered pixels require human inspection. File checksums use incremental SHA-256 over 1 MiB slices. Source deduplication retains its separate Web Crypto limit. A cancellation flag is checked between work batches and again before starting a download. See [export formats](EXPORT_FORMATS.md).

## Media lifecycle

The matching index belongs to a single inventory. Nested ZIPs have independent path and name maps. Matching starts after parsing identifies the actual transcript folders. See the [association rules](PARSER_SPECIFICATION.md#7-association).

Messages hold identifiers and metadata. `ResourceRegistry` owns the ZIPs and loose files. The reader and gallery request previews near the viewport with a 180 px margin. Two preview jobs can run at once. Consumers of the same entry and preview mode share a reference-counted URL. Large gallery previews use a canvas with a maximum dimension of 360 pixels when supported. The full viewer and original downloads use the source bytes.

Closing a player pauses it, clears its source and releases its preview. Leaving the viewport releases a thumbnail once its last consumer disappears. Work finishing after removal discards its result. Export data URLs are size-capped and have no persistent cache.

`mediaLinks.ts` changes only the selected reference and refreshes its search entry. The original transcript remains accessible from the updated document. Removing a source, clearing the tab or replacing companion files drops session-only files. Health reports aggregate the union of links across conversations. The separate counts-only download uses fixed labels and numeric totals.

Inventory keeps a 32-byte prefix and pauses the stream. JSZip can produce a larger first chunk internally. Each file reserves its expanded size in the shared tree budget, counting nested containers and their contents. Read operations reject chunks beyond the file reservation or the caller’s smaller limit. Later media reads use the same bound. Blocked files stay out of the candidate pools. Browser allocations, ZIP metadata and parser objects need additional memory.

## Stages and progress

`reading → inspecting → identifying-media → locating-text → detecting → parsing → matching → preparing`

Every input has an AbortController. Cancelling stops the current file and continues the queue. Inspection counts visited entries while the final total is unknown. The app revokes URLs and releases companion references on removal.

### Responsiveness

`core/importWork.ts` runs shared parser, association and indexing generators synchronously for direct callers or in cooperative slices during import. It checks elapsed time at bounded iteration intervals and yields to browser input after about 12 ms of work. This is a scheduling target. Large individual lines, decoding, JSZip directory loading and Web Crypto calls may take longer. This approach keeps one main-thread representation of the conversation and requires no worker or external hashing dependency.

## Security model

Threats and the mitigation that answers each one:

| Threat | Mitigation |
| --- | --- |
| ZIP bomb | per-entry, total-uncompressed, entry-count and compression-ratio limits, checked against metadata and bounded during streamed reads |
| Deeply nested archives | `maxNestingDepth` (default 3); skipped archives are reported as violations |
| Path traversal / absolute paths | `isUnsafePath()` rejects the entry, flags it and excludes it from text and media pools |
| MIME spoofing | magic-byte identification wins over extension; disagreement raises `signature-mismatch` |
| Active content (HTML/JS/SVG) | flagged, never rendered; only downloadable as original bytes |
| Script injection through message text | React text nodes everywhere; no `dangerouslySetInnerHTML` for imported content; export serializers escape `< > & " '`; the export preview is rasterized through an `<img>` instead of being injected |
| Memory exhaustion | lazy extraction, capped base64 embedding, 50 rendered results per page, 96 reader records, cancellable counting, revocation on clear |
| Accidental transmission | Production browser tests exercise offline import, reading, search, redaction and CSV download, plus the TXT companion flow. |
| Secret leakage | no application credentials are required - `docs/DEPLOYMENT.md` includes a scan step |

A frontend-only app cannot defend against a compromised browser, a malicious
extension or a compromised device. The privacy policy says so plainly instead
of implying protection it cannot provide.

## Chat page pipeline

`ExportScreen` creates the options and `prepare.ts` derives the scoped document. When redaction changes identifiers, the outgoing identity is remapped with the same participant map. The layout cache belongs to the current inputs. A change to selection, theme or media clears the previous layout.

`svg.ts` measures Unicode text with Canvas, wraps long tokens, groups adjacent senders and starts a fresh page when a block would cross the footer. It escapes all imported text. The page model carries its logical size and a stable page index. `snapshotMedia.ts` reads eligible local media only for an enabled chat preview, uses a temporary object URL, releases it on completion and falls back to the reference on a decoding failure.

`raster.ts` preserves the logical SVG viewBox while rasterizing to scaled dimensions. PNG and JPEG share one bounded canvas path. The PDF image object describes the actual JPEG width and height. The page box uses the logical dimensions converted from CSS pixels to points. `output.ts` checks the generated payload and creates a report. Print uses separate React text nodes to keep text selectable.

## Public website and local reader

`src/components/site.ts` maps every application screen to constant public text. `src/App.tsx` updates tab and social metadata as the route changes. At build time, `scripts/release.mjs` chooses the production origin and `scripts/site.mjs` builds static metadata, recovery and script policies. The public sitemap has one document. Reader state stays outside the address.

`src/screens/SiteFooter.tsx` shares navigation and developer links. `src/screens/Contact.tsx` owns the message form and permission guide. A submission builds a new payload from the typed form values only. It never serializes application state. `src/components/Consent.tsx` manages a local decision, listening for changes from other tabs. Its optional request is independent of archive processing and the local analytics engine. A full Netlify build routes that request to `netlify/functions/visit.mjs` for daily counting. Static sites serve a tiny file instead.
