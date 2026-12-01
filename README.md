# WhatsApp Export Reconstructor

A mobile-first, privacy-first, **frontend-only** reader that reconstructs a WhatsApp chat export (`.zip`) into a navigable conversation: text and multiline messages, system and group events, and media matched to the message that references it.

Everything happens in the browser tab. There is no backend, no upload endpoint, no account, no AI/LLM, no external API and no analytics.

> Not affiliated with or endorsed by WhatsApp LLC or Meta Platforms, Inc.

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
| Export | SVG, PNG, PDF, self-contained HTML, JSON, TXT and a ZIP bundle with the original media bytes |
| Storage | Memory-only by default; IndexedDB is an explicit opt-in with a one-tap delete |

## What it cannot do

- Recover deleted messages, reactions, read receipts, delivery states or original WhatsApp message ids — exports do not contain them.
- Open backups (`.db`, `.crypt14`) or single-message shares.
- Guarantee codec playback: AMR, HEIC and some MP4 profiles have no browser-native decoder. Files remain downloadable, unmodified.
- Resolve an ambiguous date convention on its own. If no sampled date has a component above 12, day and month are indistinguishable, so the app flags it and asks.

---

## Quick start

```bash
npm install
npm run dev          # local development server
npm run build        # production build (single self-contained dist/index.html)
npm run preview      # serve the production build
```

Quality commands:

```bash
npm run typecheck    # tsc --noEmit (strict)
npm run lint         # oxlint over src and tests
npm test             # vitest run — core engine unit + integration tests
npm run test:e2e     # playwright test — see docs/testing.md for browser install
```

Requires Node 20+ and a current browser. No server of any kind is needed at runtime.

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
    detection.ts   platform, clock, date order, confidence, evidence
    parser.ts      staged reconstruction, system events, attachments, diagnostics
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

- [Architecture](docs/architecture.md)
- [Parser specification & compatibility matrix](docs/parser-specification.md)
- [Archive inspection report](docs/reports/archive-inspection-report.md)
- [Export formats](docs/export-formats.md)
- [Deployment (GitHub Pages, Vercel, Netlify)](docs/deployment.md)
- [Testing](docs/testing.md)
- [Phase report, verification status and known issues](docs/reports/phase-report.md)
- Privacy policy and Terms are in the app (Settings → Privacy / Terms) and mirrored in `docs/`.

## Privacy

Default mode keeps everything in tab memory. No network request carries your data; the only requests the page makes are for its own static assets, and fonts are inlined into the build. IndexedDB persistence is opt-in and stores only the archive you selected — browser storage is not an encrypted vault. See the in-app privacy policy for the full statement.

## License

MIT — see [LICENSE](LICENSE).
