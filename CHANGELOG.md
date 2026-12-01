# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - unreleased

Delivery state: Phases 1-4 scope implemented, Phase 5 partially complete
(unit + integration suites run; Playwright E2E written but not executed in this
environment), Phase 6 documentation and static-host assets in place.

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

See `docs/reports/phase-report.md`.
