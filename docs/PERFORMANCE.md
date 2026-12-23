# Performance and resource budgets

The file limit, expanded inventory, decoded media and page bitmaps consume different resources. File size alone cannot predict whether a device can finish an export.

## Import strategy

| Resource | Default boundary | Effect |
| --- | --- | --- |
| Source archive | 2 GiB | Reject an over-limit source before processing |
| Whole-file hashing | 64 MiB | Deduplicate eligible inputs with Web Crypto. Larger ZIPs use sliced access |
| Entry count and nesting | 20,000 and depth 3 | Bound inventory work and recursive expansion |
| Uncompressed entry | 64 MiB | Report entries beyond the per-file budget |
| Total expansion | 4 GiB | Limit the declared expanded archive contents |
| Compression ratio | 200 to 1 | Flag suspicious expansion |
| Conversation text | 32 MiB | Keep decoding, parsing and indexing bounded |
| Inline data | 12 MiB per item | Limit HTML and SVG embedding |

See [compatibility](COMPATIBILITY.md) for the additional ZIP32 directory and nested-buffer limits. A 2 GiB source can contain a single media entry above the per-file budget. Inspect the health report before choosing a different export format.

## Reader and media

The reader uses a window of mounted records. A large transcript still needs its parsed records and search index. Importing several sources can consume more memory than opening them separately. Cancel long operations from the progress UI and clear unused archives before trying a smaller range.

Media is loaded through the resource registry. A compressed image becomes a pixel surface when decoded. A local video can require separate decoder buffers. Waveform extraction uses a bounded input and a short decode window. Scrolling away, dismissing a viewer and clearing a source should release the corresponding resources.

## Rendering cost

One RGBA canvas requires approximately `width × height × scale² × 4` bytes. This excludes the SVG, source files, decoder buffers, encoded output and ZIP or PDF assembly.

| Layout | Output | Approximate RGBA allocation |
| --- | --- | ---: |
| Phone 3× | 1170 × 2532 | 11.3 MiB |
| Web 3× | 2880 × 2160 | 23.7 MiB |
| Web 4× | 3840 × 2880 | 42.2 MiB |
| A4 4× | 3176 × 4492 | 54.4 MiB |
| Wide 4× | 4000 × 5600 | 85.4 MiB |

PNG and Image PDF enforce a 30,000-record ceiling. Real memory limits can be much lower. Encoders work page by page and release the scratch canvas. The layout and finished page bytes may coexist in memory. Choose a date interval, turn off media, lower the scale or switch to TXT when a tab runs out of memory. A large SVG with embedded images can still be expensive.

## Repeatable measurements

Use synthetic data only. From a clean install build the application, then run the desired measurements. Save results outside the tracked source tree.

```sh
npm run build
BENCH_OUT=../node-measures.json npm run test:bench
BENCH_OUT=../import-measures.json node scripts/measure-import.mjs
node scripts/measure-navigation.mjs ../navigation-measures.json
node scripts/measure-gallery.mjs ../gallery-measures.json
node scripts/measure-export.mjs ../export-measures.json
```

Record the revision, browser engine, CPU, memory, viewport, record count, media count, page size and scale. Compare a cold load with a warm load. For repeated runs report the median and spread alongside failures. Measure time to first readable message, navigation response, final file size, cancellation latency and memory recovery after clearing. An emulated phone viewport does not reproduce a phone's memory or decoder behavior.
