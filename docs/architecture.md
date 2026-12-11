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
imports only other core modules plus `jszip`), and it is what allows the whole
engine to be unit-tested in plain Node.

## Data flow

```
File
 └─ readZipSignature / size limits                      core/archive.ts
     └─ inspectArchive (nested archives, signatures)    core/archive.ts + core/signatures.ts
         └─ candidate ranking of text files             core/pipeline.ts
             └─ decodeTextBytes                         core/decoding.ts
                 └─ detectFormat                        core/detection.ts + core/tokenizer.ts
                     └─ parseConversation               core/parser.ts
                         ├─ participants, messages, diagnostics
                         └─ associateMedia              core/associate.ts
                             └─ buildChatDocument       core/parser.ts
                                 ├─ buildIndex          core/search.ts
                                 └─ render / export     components + core/export/*
```

All processing runs inside `runImport()` in `core/pipeline.ts`, which is the
only orchestrator. Screens never parse or unzip anything themselves.

## Domain model

`ChatDocument` (schema v1) is the single normalized shape read by the UI and by
every export format:

- `participants[]` — id, display name, source name, first-seen sequence, count
- `messages[]` — sequence, `rawTimestamp` (verbatim), optional `timestampIso`
  and `timestampMs` (wall clock, UTC-normalized for ordering only), precision,
  sender, optional `systemActor`, type, body, attachments, `isSystemEvent`,
  source line range, diagnostics
- `detection` — platform, confidence, evidence, date order, ambiguity flag,
  clock, encoding, boundary pattern id
- `importSummary` — measured counts, timings, diagnostics, unreferenced media

Id prefixes make provenance unambiguous: `p-` participants, `m-` messages,
`a-` attachments, `c-` conversations. They are generated locally by a
deterministic FNV-style hash (`core/archive.ts#stableId`) and are **not**
WhatsApp identifiers; the UI and JSON export say so explicitly.

Timestamps are stored as wall-clock ISO strings without an offset, because an
export carries no timezone. Ordering uses `Date.UTC(...)` of those components so
that the reader's own timezone can never reorder or shift a conversation.
Display always renders the stored components rather than re-formatting through
the device locale.

## Archives, identity and WhatsApp parsing

A session holds one or more archives (`ArchiveRecord` in `store.ts`). Each import
computes the archive's SHA-256 first; `archiveId` is `a-` plus the full 64-character SHA-256 digest. If hashing is unavailable, the session uses a unique fallback id and duplicate detection is unavailable for that archive.
Entry ids and conversation ids are derived from `archiveId` plus the path, and
`ResourceRegistry` keys its containers by `archiveId|containerPath`, so two
archives that both contain `IMG-0001.jpg` or `_chat.txt` stay independent.
Calling `inspectArchive` without an `archiveId` keeps the legacy ids.

The parser is intentionally WhatsApp-only. `core/whatsapp.ts` recognizes the
supported WhatsApp ZIP text-file naming patterns and invokes the WhatsApp
parser. Android and iOS identify export-origin variants, not separate messaging
services. There is no adapter registry or extension mechanism for other
platforms.

`ChatDocument` stays at schema v1. `core/domain` re-exports it under neutral
names and `migrateChatDocument()` is the single place future versions are
upgraded; unknown versions throw `UnsupportedSchemaError`.

### Integrity and health

`core/integrity.ts` provides whole-buffer SHA-256 over Web Crypto for files up to 64 MiB. Larger files are not hash-deduplicated. The default archive size limit is also 64 MiB. A hash identifies bytes; it
does not prove authorship, authenticity or admissibility. `core/health.ts` builds
the Archive Health Report from inventory metadata and measured counts. Duplicate
files are "probable": same uncompressed size and same CRC-32 from the ZIP
directory, which is not collision resistant. Nothing is merged or deleted
automatically. IndexedDB stores one explicitly selected archive and records its stable archive id. The explicit persistence opt-in preference is also stored so the restore control remains available after reload. Other archives in a multi-archive session remain in memory. Selecting a conversation explicitly replaces the persisted archive.

## Workspace, search, analytics (Phase 2)

- `core/search.ts`: per-conversation index plus `searchWorkspace` for all loaded
  conversations. Matching is on case/accent-folded text; **highlight offsets are
  computed on the original text** through a fold map (`foldWithMap`), so they stay
  correct when folding removes invisible marks or expands ligatures. Snippets
  (`makeSnippet`) window around the first match without splitting surrogate pairs.
  Regular-expression search is deliberately not offered: this build has no worker
  or timeout to contain catastrophic backtracking.
- `core/marks.ts`: pure pin/favorite/bookmark state, reading position, last opened,
  local message references. Persisted to the IndexedDB `state` store only when the
  user enabled persistence; otherwise memory only.
- `core/workspace.ts`: library rows, deterministic sort/filter, storage-usage read.
- `core/analytics.ts`: deterministic counts over present records with explicit
  caveats. It never interprets intent, emotion or relationship quality. Every
  chart in `AnalyticsScreen` has a table alternative.
- `core/searchHistory.ts`: bounded, deduplicated history, recorded only after the
  user switches "Remember my searches" on; clearable at any time.
- `core/export/csv.ts`, `options.ts`: CSV, media-category policy, title/header,
  size feasibility checks. `buildZipBundle` also writes `manifest.json` with SHA-256.

## Media lifecycle

Message objects hold attachment metadata and an `entryId` only — never a buffer.

```
ResourceRegistry (core/resources.ts)
  zips:        containerPath -> JSZip instance
  urls:        entryId -> { objectUrl, size }
  dataUrls:    entryId -> base64 (export embedding, size-capped)
  getBlob / getObjectUrl / getDataUrl / revokeEntry / revokeAll
```

Bytes are decompressed the first time a block scrolls near the viewport
(`useLazyObjectUrl` uses an IntersectionObserver with a 600px margin), cached,
and released by `revokeAll()` when the session is cleared. Settings shows live
counters for object URLs, bytes held and files extracted, so the cost of a
session is visible rather than hidden.

Inventory sniffing reads at most 32 bytes per entry through JSZip's internal
stream and pauses it, so a 400 MB video does not get decompressed to identify
its type. Files too large or blocked by a safety flag fall back to extension
identification and are marked `signatureVerified: false`, which the UI reports.

## Stages and progress

`STAGE_ORDER` is `reading → inspecting → identifying-media → locating-text →
detecting → parsing → matching → preparing`. Each stage emits
`{ status, progress, detail }`; `progress` is `null` when nothing measurable
exists, which renders an indeterminate bar. There is no timer-driven animation
anywhere in the pipeline and no artificial delay. Cancellation is cooperative:
`shouldCancel()` is checked between entries and between files, and the
resulting error is mapped to a user-facing failure with a hint.

### Why there is no Web Worker

The production build inlines the application into a single `dist/index.html`
(`vite-plugin-singlefile`), and a separate worker script cannot be inlined by
that plugin — it would be emitted as an extra file and 404 on hosts that serve
only `index.html`. The engine therefore runs on the main thread and yields
between units of work (`nextFrame()` between files and every 25 export
records). This is a deliberate, documented trade-off; if the deployment target
ever serves a full `dist/` directory, moving `core/pipeline.ts`,
`core/search.ts` and `core/export/*` into a worker requires no API change,
because they are already React-free and message-shaped.

## Security model

Threats and the mitigation that answers each one:

| Threat | Mitigation |
| --- | --- |
| ZIP bomb | per-entry, total-uncompressed, entry-count and compression-ratio limits, checked from ZIP metadata before extraction |
| Deeply nested archives | `maxNestingDepth` (default 3); skipped archives are reported as violations |
| Path traversal / absolute paths | `isUnsafePath()` rejects the entry, flags it and excludes it from text and media pools |
| MIME spoofing | magic-byte identification wins over extension; disagreement raises `signature-mismatch` |
| Active content (HTML/JS/SVG) | flagged, never rendered; only downloadable as original bytes |
| Script injection through message text | React text nodes everywhere; no `dangerouslySetInnerHTML` for imported content; export serializers escape `< > & " '`; the export preview is rasterized through an `<img>` instead of being injected |
| Memory exhaustion | lazy extraction, capped base64 embedding, bounded search results (400), revocation on clear |
| Accidental transmission | Static source review found no application fetch/XHR upload client or remote asset dependency. This is not runtime network evidence; the Playwright network-contract audit remains required. |
| Secret leakage | no API keys, no `.env` values, nothing to leak — `docs/deployment.md` includes a scan step |

A frontend-only app cannot defend against a compromised browser, a malicious
extension or a compromised device. The privacy policy says so plainly instead
of implying protection it cannot provide.
