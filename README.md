# WhatsApp Export Reconstructor

Open an exported WhatsApp ZIP or TXT in your browser, read the conversation in source order, find a message or attachment and save a selected copy. A chat can stay in the current tab for the whole session. You can also save one source in this browser for later.

[Open the reader](https://warecon.netlify.app/) · [Contact](https://warecon.netlify.app/#/contact) · [About the developer](https://stackiid.github.io/portfolio/) · [Source](https://github.com/stackiid/whatsapp-export-reconstructor) · [Report an issue](https://github.com/stackiid/whatsapp-export-reconstructor/issues) · [Changes in 10.6.0](CHANGELOG.md)

This independent, open-source reader has no affiliation with or endorsement from WhatsApp or Meta. It works with exported files. It cannot access your account, open encrypted backups, recover absent history, send messages or restore a conversation into WhatsApp.

> **Before using a private archive**
>
> Use a browser profile you trust. Opening the site contacts the host. The reader processes selected files locally, without a chat upload service, analytics SDK or sign-in. The optional site count is off until you allow it. Contact sends only a message you choose to submit and its contact details. Opening an external link can contact another service. Saved browser data and downloads have separate lifetimes. Read the [privacy guide](PRIVACY.md) before sharing a device or a result.

## Contents

- [First conversation](#first-conversation)
- [Chat screenshots](#chat-screenshots)
- [Choosing an export](#choosing-an-export)
- [How it works](#how-it-works)
- [Local development](#local-development)
- [Project structure](#project-structure)
- [Verification](#verification)
- [Publishing](#publishing)
- [Compatibility and limits](#compatibility-and-limits)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)
- [Contributing and licensing](#contributing-and-licensing)

## First conversation

1. In WhatsApp, use the conversation's **Export chat** action. Include media if you want to view attachments. The site's **How to export** guide covers the available source formats.
2. Select **Import WhatsApp Chat** or drop the ZIP or TXT onto the page. A single recognized chat can open directly. For multiple conversations, find the title in **Chats** and open it.
3. Check the first and last records. In **Review transcript**, compare ambiguous dates with known events. Confirm the origin only when you know it. Check **This export contains only part of the history** for a known gap or limited range. Apply changes to that transcript.
4. Use **Which participant are you?** to search for a name or digits from a phone number. Choose **This is me** to align your messages on the right. Leaving identity unset keeps sender labels available.
5. Try **Search** with a quoted phrase, a participant, an attachment name or a date range. Use **Jump** to reach a day or source record. **Message actions** provides the original lines and bookmarks. Find bookmarks in **Saved**.
6. Check any missing or ambiguous attachments. Choose a matching local file if one is available. Review the conversation and sharing options before exporting.
7. When finished, clear the session. Remove any saved source separately if you no longer need it. Files in Downloads remain on disk.

### Try an invented transcript

Save this UTF-8 text as `WhatsApp Chat with Riverside.txt`. The second message spans two lines. The final reference intentionally has no image file.

```text
16/04/2026, 18:32 - Rosa: Did you make it to the lake?
16/04/2026, 18:33 - Maya: Just in time for sunset.
The last train leaves at eight.
16/04/2026, 18:34 - Maya: IMG-20260416-WA0001.jpg (file attached)
```

Search for `"last train"`. Inspect the source lines, choose Maya as your side of the conversation and preview a phone screenshot. The missing image should stay identifiable. A reader cannot infer its contents from the filename.

## Chat screenshots

Choose **Export** in an open chat. If you have selected several conversations, narrow the selection to one chat first. Select **Phone screenshot** or **Web screenshot**. Both shortcuts set PNG, the chat appearance, the current app theme and 3× output. Recheck the selection, participant alignment and media controls. Use **Preview layout** to examine each page. **Generate PNG** saves a single image or a ZIP of numbered images and a manifest.

| Canvas | Logical layout | 3× download | 4× download |
| --- | ---: | ---: | ---: |
| Phone | 390 × 844 | 1170 × 2532 | 1560 × 3376 |
| Web | 960 × 720 | 2880 × 2160 | 3840 × 2880 |
| A4 | 794 × 1123 | 2382 × 3369 | 3176 × 4492 |
| US Letter | 816 × 1056 | 2448 × 3168 | 3264 × 4224 |
| Wide | 1000 × 1400 | 3000 × 4200 | 4000 × 5600 |

**Page size** changes how much text fits. **Output scale** changes the pixel density of that layout. Raising the scale sharpens the type and drawn shapes. Original image detail still depends on the supplied files. Large pages require more memory.

The renderer builds pages from the reviewed records. It can include messages outside the visible reader window while keeping toolbars, unrelated chats and browser chrome out of the image. The date chips, sender grouping, compact timestamps, wallpaper, proportionally fitted photos and stickers use the chat appearance. **Modern** provides a report layout with more source context.

With **Include media** enabled, you can also enable **Video frames and voice waveforms** for chat pages. A supported clip can contribute a still, and a short decodable audio file can contribute its measured waveform. Unsupported items fall back to references. These static previews may disclose information. Inspect each page before sharing.

The footer identifies a reconstruction. Missing messages, read receipts, delivery state and a participant's identity cannot be established from appearance. Keep the original file for comparison.

## Choosing an export

Narrow the selection by the available date, month, participant, search or record controls. **Review** shows the count, attachment policy and omissions. **Preview selected records** allows inspection independently of visual pagination.

| Goal | Format | What you receive |
| --- | --- | --- |
| Read or quote the words | TXT | Raw clock text, day separators, file markers, original order and multiline content |
| Analyse rows | CSV | UTF-8 with BOM, CRLF, quoted multiline cells and protection for formula-like values |
| Process records programmatically | JSON | Schema 3, local IDs, source positions, date confidence, diagnostics and attachment metadata |
| Read offline with media | HTML | Escaped standalone document, inline styles, permitted small embedded files and native playback |
| Enlarge text and drawings | SVG | Scalable text and shapes with raster images, split into pages where needed |
| Share an image | PNG | Lossless page images at 1× through 4× |
| Keep a fixed layout | Image PDF | Paginated JPEG images at the chosen scale. Text is rasterized |
| Select text in a PDF | Print / Save as PDF | Browser print dialog with text and attachment references. Check font coverage and pagination |
| Keep original attachments | ZIP | Transcripts, selected original files and a manifest. Multi-chat ZIP uses separate TXT and JSON folders without media |
| Inspect processing | Documentation bundle | Transcripts, processing details, file checksums and eligible originals according to the review |

**Share a redacted copy** applies protective defaults. Inspect the proposed changes, title, header and filenames. Exclude any file that could identify someone. Automatic checks have limits, particularly with images, voices and metadata. A checksum identifies bytes and cannot establish authorship. See [export rules](docs/EXPORT_FORMATS.md) and [field definitions](docs/EXPORT_SCHEMA.md).

## How it works

### 1. Source intake

```mermaid
flowchart LR
  A[Choose files] --> B{Source type}
  B -->|TXT| C[Read transcript]
  B -->|ZIP| D[Check archive limits]
  D --> E[Inventory entries]
  E --> C
  D -->|Rejected| F[Explain and retry]
```

Each source has its own inventory and health information. The reader can keep successful sources when a different input fails. It uses bounded reads for large ZIPs and reads eligible attachment data on demand.

### 2. Reconstruction and corrections

```mermaid
flowchart LR
  A[Decode text] --> B[Find message boundaries]
  B --> C[Group continuation lines]
  C --> D[Resolve senders and dates]
  D --> E[Build ordered records]
  E --> F{Review needed}
  F -->|Apply correction| D
  F -->|Ready| G[Open chat]
```

The parser retains source positions. Dates are wall-clock values. Unknown dates and ambiguous date conventions require care. A reparse operates on the selected transcript and keeps the source available.

### 3. Attachment matching

```mermaid
flowchart LR
  A[Reference] --> B[Search source inventory]
  B --> C{Unique match}
  C -->|Yes| D[Check preview type]
  C -->|No| E[Show missing or ambiguous state]
  E --> F[Choose a file]
  F --> D
  D --> G[Preview or show reference]
```

A successful match and browser playback are separate results. A codec failure does not imply that the original is missing. Attachment overrides can be reviewed and undone.

### 4. Navigation

```mermaid
flowchart LR
  A[Ordered records] --> B[Search index]
  B --> C[Combine filters]
  C --> D[Result list]
  D --> E[Jump to record]
  A --> F[Calendar and bookmarks]
  F --> E
  E --> G[Inspect original lines]
```

The reader renders a window of the conversation. Search results, dates and bookmarks point back to records. Analytics summarizes imported records only. A partial export cannot establish a person's total activity.

### 5. Preparing a copy

```mermaid
flowchart LR
  A[Select records] --> B[Apply sharing rules]
  B --> C[Review changes]
  C --> D{Protected value found}
  D -->|Yes| E[Block and revise]
  E --> B
  D -->|No| F[Prepare output]
  F --> G[Check the generated file]
```

The sharing pipeline works on a derived document. The original remains available. Review the final file yourself, including metadata and visible pixels.

### 6. Visual output

```mermaid
flowchart LR
  A[Prepared chat] --> B[Measure text and media]
  B --> C[Paginate bubbles]
  C --> D[SVG layout]
  D --> E[Preview or save SVG]
  D --> F[Rasterize at selected scale]
  F --> G[PNG pages]
  F --> H[Image PDF]
```

A shared page model keeps the preview and download aligned. Higher-resolution PDF pages use their actual image dimensions while the physical paper size stays fixed. Browser print follows a separate text layout.

### 7. Session and storage

```mermaid
flowchart LR
  A[Open source] --> B[Current tab]
  B --> C{Save explicitly}
  C -->|Yes| D[One saved source in IndexedDB]
  D --> E[Reopen after reload]
  E --> B
  C -->|No| F[Clear session]
  D --> G[Remove saved copy]
```

Saving a TXT retains its transcript. Separately chosen companion files must be selected again. Confirm replacement before switching the saved source. IndexedDB is local browser storage and anyone with access to that profile may be able to open it.

## Local development

Use Node.js **22.24.0** from [the pinned version](.nvmrc) and npm **10.9.11**. The lockfile fixes the dependency tree. If using the source ZIP, extract it and start with `npm ci` in the directory containing `package.json`.

```sh
git clone https://github.com/stackiid/whatsapp-export-reconstructor.git
cd whatsapp-export-reconstructor
npm ci
npm run dev
```

Open the address printed by Vite. A repository checkout follows the selected Git branch. For the precise packaged version, use the matching release source. There is no application server, database provisioner or secret to configure.

### Stack

| Area | Implementation |
| --- | --- |
| Interface | React and React DOM 19.2.6, TypeScript 5.9.3, Zustand 5.1.0 |
| Styling | Tailwind CSS 4.1.17, local CSS, clsx and tailwind-merge |
| Files | JSZip 3.10.2, File and Blob APIs, browser decompression, Web Crypto and @noble/hashes 1.8.0 |
| Rendering | SVG, Canvas 2D, HTML media elements, Web Audio and browser printing |
| Assets | Figtree Variable, Noto Naskh Arabic and Font Awesome Free Solid 6.7.2 |
| Tooling | Vite 7.3.8, vite-plugin-singlefile, Vitest, Playwright, Oxlint and Sharp |

### Build settings

The development defaults work without environment variables. The build reads process variables. [The environment example](.env.example) describes local use. Keep credentials and user content out of the build.

| Setting | Purpose |
| --- | --- |
| `VITE_BASE_PATH` | Base path, default `/`. A project site uses a path with leading and trailing slashes |
| `SITE_URL` | HTTPS site address for public metadata and crawler files |
| `PROJECT_REPOSITORY` | GitHub owner and repository for public links |
| `VITE_TEST_BASE_PATH` | Optional local override for the Playwright subpath suite |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Optional path to an existing Chromium executable for browser tests |
| `BENCH_OUT` | Optional output path when measuring performance |

## Project structure

| Path | Responsibility |
| --- | --- |
| [src/App.tsx](src/App.tsx) and [src/store.ts](src/store.ts) | Hash routes, session state, import lifecycle and screen transitions |
| [src/components](src/components) and [src/screens](src/screens) | Reusable controls, reader, review, gallery, analytics and export workflow |
| [src/core](src/core) | Source limits, decoding, parsing, normalization, matching, search, calendar, analytics and storage |
| [src/core/export](src/core/export) | Selection, serializers, print data, page layout, encoding and file reports |
| [src/core/redaction](src/core/redaction) and [src/core/evidence](src/core/evidence) | Derived copies, protected-value checks and documentation bundles |
| [public](public) | Local icons, manifest, legal notices, social cards and route fallback assets |
| [scripts](scripts) | Distribution checks, site metadata, asset tools and performance probes |
| [tests](tests) | Synthetic fixtures, unit, integration, performance and browser tests |
| [.github/workflows](.github/workflows) | Validation and approved publication |

## Verification

```sh
npm run check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=2
npm run test:e2e:subpath -- --workers=2
```

The first command runs type checking, lint, the regular Vitest suite, third-party notice checks, a production build and distribution inspection. The root browser suite runs desktop Chromium, Firefox and WebKit plus mobile Chromium and WebKit profiles. The project-path suite uses Chromium. Tests generate fictional data. Mobile emulation cannot validate physical phones.

| Task | Command |
| --- | --- |
| Type checking and lint | `npm run typecheck` and `npm run lint` |
| Unit and integration tests | `npm test` |
| Optional large synthetic cases | `npm run test:bench` |
| Production preview | `npm run build` then `npm run preview` |
| Inspect local distribution | `npm run verify:dist -- dist` |
| Regenerate and check attribution | `npm run notices` then `npm run verify:notices` |
| Regenerate brand or social assets | `npm run brand` or `npm run social` |
| Netlify build and recheck | `npm run build:netlify` then `npm run verify:netlify` |
| Vercel build and recheck | `npm run build:vercel` then `npm run verify:vercel` |
| GitHub Pages build and recheck | `npm run build:pages` then `npm run verify:pages` |

## Publishing

The primary site is [warecon.netlify.app](https://warecon.netlify.app/). For the full Netlify deployment, connect the project directory containing [netlify.toml](netlify.toml). A clean checkout uses `npm ci`, then `npm run build:netlify`. Netlify publishes `dist/` and bundles the optional daily counter in `netlify/functions/`. For a quick static deployment, extract the Netlify ZIP and upload the folder containing `index.html`. The static build includes both screenshot formats but has no server-side counter.

[Release settings](release.json) also define the GitHub Pages path `/whatsapp-export-reconstructor/`. After the project-path tests, run `npm run build:pages` and compare `dist/` with `dist-subpath/`. Vercel uses [vercel.json](vercel.json). Serve public releases over HTTPS. Publish only the build output as static files. Keep the source, credentials, chat archives and test reports outside it.

[Validation](.github/workflows/validate.yml) checks the application and browser profiles. [Publication](.github/workflows/deploy.yml) requires a manual confirmation and the approved full commit SHA on main. The public build supplies canonical and social metadata, a manifest, a sitemap and a 404 page. The local build discourages indexing. Hash routes keep the reader under a project path and private conversations have no public page URLs.

See the [deployment guide](docs/DEPLOYMENT.md) for Netlify, Vercel, GitHub Pages, post-release checks and recovery. A successful local build alone cannot confirm which version the live site serves.

## Compatibility and limits

| Resource | Default |
| --- | --- |
| ZIP input | 2 GiB, or 2,147,483,648 bytes |
| Entries and nesting | 20,000 entries and depth 3 |
| Expanded content | 64 MiB per entry and 4 GiB total, with a separate nested archive budget |
| Conversation text | 32 MiB |
| Whole-file duplicate detection | Up to 64 MiB when Web Crypto is available |
| HTML and page images | Up to 12 MiB per embedded source file |
| PNG and Image PDF | Up to 30,000 selected records, subject to device memory |

Large ZIPs use sliced ZIP32 access. Browser support for raw decompression, video codecs, storage quota, font fallback, Canvas limits and available memory varies. The initial ZIP limit does not guarantee that every file inside can be processed. See [compatibility](docs/COMPATIBILITY.md).

The reader uses a single-pane layout on narrow screens, a chat list on wider screens, keyboard focus indicators, light and dark palettes and reduced-motion handling. Custom checkboxes and switches preserve control semantics. Use arrow keys to move within a segmented radio group and Space to toggle a checkbox. The [accessibility guide](docs/ACCESSIBILITY.md) covers manual checks.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| No conversation found | Check for a WhatsApp TXT in the archive. Export a chat from the app if you selected a backup |
| Dates appear reversed | Compare two identifiable days in **Review transcript**, choose the order and apply it to that transcript |
| All bubbles are on the left | Pick your participant in the reader and reopen Export |
| Attachment missing or ambiguous | Inspect the reference and candidate files. Supply a companion file or choose a match manually |
| Video or audio will not play | Check the original in a trusted local player. The browser may lack the codec |
| Download blocked by privacy check | Inspect the title, header, filenames and proposed replacements. Remove the exposed value and preview again |
| Blank page or interrupted image export | Try 2× or a smaller range. Choose SVG for vector text or TXT for very large selections |
| Saved TXT reopens without photos | Select the companion files again. Only the source transcript is saved |
| Pages opens the wrong path | Recheck the base path, site URL, workflow SHA and the deployed artifact |

## Documentation

| Topic | Guides |
| --- | --- |
| Inputs | [WhatsApp formats](docs/WHATSAPP_FORMAT_SUPPORT.md), [parser specification](docs/PARSER_SPECIFICATION.md), [compatibility](docs/COMPATIBILITY.md) |
| Application | [Architecture](docs/ARCHITECTURE.md), [interface design](docs/UI_DESIGN_SYSTEM.md), [accessibility](docs/ACCESSIBILITY.md) |
| Exports | [Formats and sharing](docs/EXPORT_FORMATS.md), [schema](docs/EXPORT_SCHEMA.md) |
| Quality | [Tests](docs/TESTING.md), [performance](docs/PERFORMANCE.md), [private comparison](docs/PRIVATE_COMPARISON.md), [security review](docs/SECURITY_REVIEW.md) |
| Release | [Deployment](docs/DEPLOYMENT.md), [release checklist](docs/RELEASE_CHECKLIST.md) |

## Contributing and licensing

Report reproducible problems through [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) using invented examples. For sensitive reports, follow [SECURITY.md](SECURITY.md). Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md) before submitting changes.

Copyright © 2026 WhatsApp Export Reconstructor contributors. The project is open source under the [MIT License](LICENSE). Keep the copyright and permission notice in copies or substantial portions of the software. See the [third-party notices](public/THIRD_PARTY_NOTICES.txt) for dependencies, fonts and icons.

**Copying or duplicating without permission is strictly prohibited.** The MIT license supplies permission for the project's code under its terms. For material outside that license, check the [permission guide](https://warecon.netlify.app/#/permissions) and obtain any required written approval from the rights holder. For questions, use [Contact](https://warecon.netlify.app/#/contact) or email [Ubaid Ahmad](mailto:iubaidahmad303@gmail.com).
