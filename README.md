# WhatsApp Export Reconstructor

A mobile-first, privacy-first, **frontend-only** reader that reconstructs a WhatsApp chat export (`.zip`) into a navigable conversation: text and multiline messages, system and group events, and media matched to the message that references it.

Everything happens in the browser tab. There is no backend, no upload endpoint, no account, no AI/LLM, no external API and no tracking. Conversation statistics run locally.

> Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.

**Phase 1 is ready for review.** Read the [baseline and regression results](docs/reports/phase-01-baseline.md) for the build, browser checks, measurements and release gaps. This is a development snapshot.

---

## What it does

| Area | Behavior |
| --- | --- |
| Import | File picker and drag-and-drop of a `.zip`; nested archives are opened to a bounded depth |
| Inspection | Real inventory: entry count, sizes, nesting depth, signatures, duplicate names, safety flags |
| Detection | Platform (Android/iOS), clock, date convention, encoding, media presence — each with confidence and evidence |
| Overrides | Platform and date convention can be corrected per conversation file, then re-parsed |
| Reconstruction | Multiline bodies, sender names, system events, group events with actors, attachment references |
| Media | Images, GIF, video, audio/voice notes, stickers, documents — matched only when the export names the file |
| Missing media | Reported as `missing`, `ambiguous` or `unsupported`; never guessed or substituted |
| Search | Unicode- and case-insensitive, quoted phrases, filters by participant / date range / type / media state |
| Views | WhatsApp-faithful and Modern presentations, light and dark themes, same normalized data |
| Gallery | Category tabs with real counts, plus separate missing and unreferenced sections |
| Export | SVG, PNG, PDF, self-contained HTML, JSON, TXT, CSV, a ZIP bundle with the original media bytes, and a documentation bundle (numbered transcript, processing record, SHA-256 manifest) |
| Redaction | Optional, applied to a copy: participant names, phone numbers, emails, chosen records, a date range, chosen attachments, source file names; output is re-scanned before download |
| Analytics | Deterministic counts with stated limits; every chart has a table alternative |
| Multi-archive | Several ZIPs per session, SHA-256 duplicate detection for archives up to 64 MiB, per-archive health report |
| Storage | Memory-only by default; IndexedDB is an explicit opt-in for one selected archive, with a user-accessible delete |
| Limits | 64 MiB default ZIP size, 64 MiB per-entry uncompressed size, 256 MiB total uncompressed size, 32 MiB text file size |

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
npm run build        # production build (single self-contained dist/index.html)
npm run preview      # serve the production build
```

The tested toolchain is Node 22.24.0 and npm 10.9.11. With nvm, run `nvm install` and `nvm use` in this folder first. Use a local HTTP preview to test the static app. The production site needs no application server.

## Verification

```bash
npm run check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=2
npm run test:e2e:subpath
npm run test:bench
```

See [testing](docs/testing.md) for paths, environment options and what each check covers. Publication requires a separate manual workflow.

## Using it

1. In WhatsApp, export the chat (Android: menu → More → Export chat; iOS: contact/group name → Export Chat). Choose *with* or *without* media.
2. Open the app and press **Import WhatsApp Chat**, or drop the `.zip` anywhere on the page.
3. Watch the eight real stages, then review detection. Correct the platform or date convention if the evidence is weak, and re-parse.
4. Read the conversation. Search it, open the gallery, jump by date, then export in the format you need.
5. Clear the session when finished — every object URL is revoked immediately.

---

## Project layout

```
src/
  core/            domain layer, no React
    archive.ts     safe ZIP inspection, limits, traversal/ratio guards, lazy header sniffing
    signatures.ts  magic-byte file identification
    decoding.ts    BOM/UTF-8/windows-1252/UTF-16 decoding with evidence
    tokenizer.ts   message-boundary patterns + sender split
    detection.ts   Android/iOS WhatsApp export origin, clock, date order, confidence
    parser.ts      staged WhatsApp reconstruction, system events, attachments, diagnostics
    whatsapp.ts    WhatsApp-only filename recognition and parsing entry point
    associate.ts   evidence-based media association
    resources.ts   lazy Blob/object-URL registry with revocation
    search.ts      index, phrase search, filters, day buckets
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
public/            robots.txt, sitemap.xml, manifest, 404, icons, social preview
```

## Documentation

- [Phase 1 report and regression table](docs/reports/phase-01-baseline.md)
- [November remediation handoff (historical)](docs/reports/remediation-2026-11-28.md)

- [Architecture](docs/architecture.md)
- [Parser specification & compatibility matrix](docs/parser-specification.md)
- [Archive inspection report](docs/reports/archive-inspection-report.md)
- [Export formats](docs/export-formats.md)
- [Deployment (GitHub Pages, Vercel, Netlify)](docs/deployment.md)
- [Testing](docs/testing.md)
- [Capability and compatibility matrix](docs/compatibility.md)
- [WhatsApp format support record](docs/whatsapp-format-support.md)
- [Export schema reference](docs/export-schema.md)
- [Security review](docs/reports/security-review.md), [accessibility review](docs/reports/accessibility.md), [performance measurements](docs/reports/performance.md)
- [Release checklist](docs/release-checklist.md) (nothing is signed off)
- [Earlier phase report and known issues (historical)](docs/reports/phase-report.md)
- Privacy policy and Terms are in the app under Settings.

## Privacy

Chat content stays in tab memory by default. The production browser test turns the network off after loading the page, then imports, searches, examines analytics, previews redaction and downloads CSV. See the report for the exact scope. Opting into IndexedDB stores one selected archive plus reader marks, positions and optional search history. Anyone with access to this browser profile may read that data. Settings lets you clear it.

## Bundled assets

The app inlines Figtree Variable from `@fontsource-variable/figtree` under SIL OFL 1.1. Font Awesome Free solid SVG icons by Fonticons, Inc. use CC BY 4.0. The rendering code uses MIT. HTML and SVG exports and the fallback 404 page use system fonts. See [third-party notices](public/THIRD-PARTY-NOTICES.md) for the dependency inventory. After a dependency change, run `npm run notices`, review the result and run `npm run verify:notices`.

## License

MIT — see [LICENSE](LICENSE).
