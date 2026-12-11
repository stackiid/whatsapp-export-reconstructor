> Historical audit or measurement record. These observations predate the current remediation and are not proof of current behavior. Re-run the documented checks before using this report for release decisions.

# Performance measurements

Source: `tests/perf/benchmark.test.ts` (opt-in), results in `docs/reports/performance-results.json`.

**Environment:** Node v22.23.5 (V8), linux/x64, 1 core of an Intel Xeon @ 2.10 GHz, 4 GB RAM.
These are **Node timings, not browser measurements**. A browser tab has different memory limits,
garbage-collection behavior and main-thread constraints, and none of that was measured here.
Synthetic data: six participants, short English-like messages, roughly 1 attachment marker per
250 records, a phone number and email every 997 records.

| Scenario | Size | Time | Heap growth | Process RSS after |
| --- | --- | ---: | ---: | ---: |
| Parse + normalize | 1,000 records | 33 ms | 3.8 MB | 79 MB |
| Parse + normalize | 10,000 records | 306 ms | 17.7 MB | 112 MB |
| Parse + normalize | 100,000 records (8.4 MB text) | 1.6 s | 120 MB | 229 MB |
| Parse + normalize | 250,000 records (21 MB text) | 4.0 s | 284 MB | 489 MB |
| Build search index | 100,000 | 222 ms | 34 MB | |
| Search, rare two-term query | 100,000 | 49 ms | | |
| Search, phrase | 100,000 | 38 ms | | |
| Search, very common term | 100,000 | 2 ms | | stops at the 400-hit cap |
| Analytics | 100,000 | 208 ms | 8 MB | |
| Export TXT (8.4 MB) | 100,000 | 130 ms | 30 MB | |
| Export JSON (64 MB) | 100,000 | 529 ms | 155 MB | |
| Export CSV (17 MB) | 100,000 | 358 ms | 50 MB | |
| Export HTML, no media | 10,000 | 55 ms | 18 MB | |
| Redaction (names, phones, emails) | 100,000 | 1.9 s | 45 MB | |
| Documentation bundle, no media | 10,000 | 909 ms | 27 MB | hashes each file |
| Import, 2,000 small media entries | 1.1 MB zip | 301 ms | 11 MB | |
| Import, nested ZIP | 2 levels | 71 ms | 13 MB | |
| Import, 250,000-record text file | 3.6 MB zip (21 MB text) | 4.9 s | 283 MB | 677 MB |
| SHA-256 | 64 MB | 566 ms | 1 MB | |

## What was found and fixed while measuring

1. **Quadratic regex on long lines.** The attachment pattern was unbounded, so one long
   message made parsing quadratic: 50 KB took 2.6 s, 100 KB 9.4 s, 200 KB 34 s. It is now
   bounded and anchored; 1.6 MB of one line parses in 70 ms. A stress matrix of 16 hostile
   200 KB line shapes (runs of dots, colons, brackets, "added", "<attached:" and so on) now
   all finish under 0.4 s except whitespace-only text, which is linear at about 3 s per MB.
2. **Redaction cost.** 8.2 s at 100,000 records, which would have frozen the export screen
   (and recomputed on every keystroke in the title field). Name folding now skips the position
   map for texts that cannot match, and redaction is cached independently of title, header and
   layout options. Now 1.9 s, and only when a redaction rule changes.

## Not measured

- Anything in a real browser: memory ceiling per tab, main-thread blocking, scrolling of the
  reader with very long conversations, the media gallery with thousands of items.
- SVG, PNG and PDF rendering (needs canvas); PNG/PDF are capped at 30,000 records.
- Archives larger than the 21 MB text file above, and multi-hundred-megabyte media archives.
- Import of several archives at once.

JSON is the heaviest export (64 MB for 100,000 records, 155 MB heap while building). A browser tab
may fail well before that on a low-memory phone; the limit has not been measured.
