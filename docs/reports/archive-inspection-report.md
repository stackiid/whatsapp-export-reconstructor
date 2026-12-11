> Historical audit or measurement record. These observations predate the current remediation and are not proof of current behavior. Re-run the documented checks before using this report for release decisions.

# Archive inspection report

## 0. Status of the supplied reference archive

**`Chats.zip` was not available in this build environment.** This is a verified
finding, not an assumption. The searches performed:

```
find / -maxdepth 4 -iname "*chats*.zip"      → no results
ls -la /mnt/data                             → directory does not exist
ls -la /mnt/user-data, /tmp                  → no uploaded archive
ls -la <project root>                        → only the Vite scaffold
```

Consequences, stated plainly:

1. The preliminary observations quoted in the brief (8 chat archives, 5 with
   media, ~110 MB, ~580 lines, JPG/WEBP/MP4/OPUS/PDF, nested ZIPs) could **not**
   be re-verified. They are treated as unconfirmed.
2. No real user content was inspected, so no private data can appear in this
   report, in the repository, in tests or in the UI.
3. The parser, detector and association engine were specified against the
   publicly documented WhatsApp export shapes and validated with **structural
   sample fixtures**, which are labelled as such in `tests/fixtures/samples.ts`.
4. The 17-point report below is delivered as (a) the measurement procedure, (b)
   the results measured on the generated verification corpus in this
   environment, and (c) the fields that must be filled in from the real archive
   as soon as it is available.

## 1. How to reproduce the inspection against a real archive

Open the app, import the archive, then read **Import review**. Every field in
this report is rendered there from measured data:

- archive size, entry count, nested archive count and depth
- uncompressed total, rejected entries, safety flags, limit violations
- media counts by category, text file count
- per-conversation detection evidence, confidence, encoding, record counts,
  multiline count, system event count, attachment statuses, diagnostics
- measured timings for inspection, parsing and association

No content is printed to the console and nothing is transmitted.

## 2. Required report fields

| # | Field | Verification corpus result (this environment) | Real `Chats.zip` |
| --- | --- | --- | --- |
| 1 | Archive size and integrity | 12-entry ZIP generated with JSZip; signature `PK\x03\x04` verified; CRC checks delegated to JSZip | *to be measured* |
| 2 | ZIP entry count | 9 usable entries + 1 rejected unsafe path + directory entries | *to be measured* |
| 3 | Nested archives and depth | 1 nested archive (`Inner Chat.zip`) at depth 1; depth cap 3 | *to be measured* |
| 4 | TXT file count and paths | 2 (`Trip _chat.txt` at root, `Inner Chat.zip//WhatsApp Chat with Dana Reyes.txt`) | *to be measured* |
| 5 | Media count by detected type | 1 JPEG, 1 MP4, 1 WEBP (sticker), 1 Ogg/Opus, 1 PDF | *to be measured* |
| 6 | File sizes and largest entries | reported per entry from ZIP metadata; largest = the fake MP4 (8 KB) | *to be measured* |
| 7 | Filename patterns | `IMG-YYYYMMDD-WA000n.jpg`, `VID-…mp4`, `STI-…webp`, `PTT-…opus`, `<name> _chat.txt`, `WhatsApp Chat with <name>.txt` | *to be measured* |
| 8 | Text encodings | UTF-8, UTF-8 with BOM, UTF-16LE, windows-1252 fallback all exercised by tests | *to be measured* |
| 9 | Timestamp patterns | `[DD/MM/YYYY, HH:MM:SS]` (Android 24h), `DD/MM/YYYY, HH:MM -` (Android dash), `[M/D/YY, H:MM:SS AM]` (iOS 12h) | *to be measured* |
| 10 | Sender and participant patterns | `Sender: body`; names with spaces and apostrophes; phone-number-only senders supported | *to be measured* |
| 11 | Group/system event patterns | encryption notice, `X added +NN …`, `Missed voice call`, `You deleted this message` | *to be measured* |
| 12 | Multiline patterns | continuation lines joined with `\n`; blank lines preserved; line range recorded | *to be measured* |
| 13 | Attachment placeholders | `<attached: F>`, `F (file attached)`, bare filename, `<Media omitted>`, `image/video/sticker/GIF/audio/document/contact card/location omitted` | *to be measured* |
| 14 | Unidentifiable files | entries whose header cannot be read are marked `signatureVerified: false` and identified by extension only, with a note in the UI | *to be measured* |
| 15 | Ambiguous or malformed records | ambiguous dates flagged per message; unparsable timestamps keep the raw string; headerless blocks are kept as unparsed records with line ranges | *to be measured* |
| 16 | Android vs iOS differences observed | see the comparison below; established from documented shapes, **not** from the supplied corpus | *to be confirmed* |
| 17 | Parser cases still needing real evidence | see the open list below | *open* |

## 3. Android vs iOS differences the parser relies on

| Aspect | Android | iOS |
| --- | --- | --- |
| Timestamp wrapper | `[DD/MM/YYYY, HH:MM:SS]` (modern) or `DD/MM/YYYY, HH:MM -` (older) | `[M/D/YY, H:MM:SS AM/PM]` |
| Clock | 24-hour, seconds usually present | 12-hour with meridiem |
| Date order | follows device locale, commonly day-first | follows device locale, commonly month-first |
| Attachment reference | `IMG-…jpg (file attached)` | `<attached: IMG-…jpg>` and `… (file attached)` |
| Omitted media wording | `<Media omitted>`, `image omitted` | `image omitted`, `Media omitted` |
| Text file name | `<chat> _chat.txt` | `WhatsApp Chat with <name>.txt` or `Message.txt` |
| Invisible marks | U+200E before filenames | U+200E before filenames, U+200F in RTL content |

Detection scores pattern families across up to 4,000 sampled candidate lines,
adds filename and marker evidence, and reports `high`, `medium` or `low`
confidence. With one sample per platform, `high` is only claimed when the
pattern family matches consistently and the other family has zero hits — the
code says so in `core/detection.ts`.

## 4. Safety results measured in this environment

| Check | Result |
| --- | --- |
| Non-ZIP file rejected | `not-a-zip` error with an actionable message |
| Absolute/`..` entry path | flagged `path-traversal`, excluded from text and media pools, violation recorded |
| Entry-count limit | violations recorded, inventory truncated at the limit |
| Nesting depth limit | nested archive skipped, violation recorded |
| Size limit | `too-large` error before any decompression |
| Cancellation | `cancelled` error, resources released |
| Duplicate basenames | `duplicate-name` flag; equal sizes resolved to the first occurrence, differing sizes reported `ambiguous` |
| Compression ratio | entries above the ratio with >1 MB uncompressed are not extracted |
| Active content | SVG flagged `active-content`, never rendered, downloadable only |

Note: JSZip normalizes `..` segments when **writing** an archive, so the
generated hostile fixture uses an absolute path, which survives. The `..` case
is covered directly by the `isUnsafePath()` unit test.

## 5. Open parser cases needing real evidence

1. Whether the supplied corpus mixes Android and iOS exports with **hour-only**
   timestamps or non-standard regional separators.
2. Actual distribution of `ambiguous` dates (both components ≤ 12) across the
   eight chats.
3. Whether any group export uses `X added you` / `You were added` phrasings not
   in the rule table.
4. Real OPUS/OGG playback behaviour per browser on the supplied voice notes.
5. Whether any nested ZIP contains a second-level nested ZIP (depth 2+).
6. Whether any document attachment is an `.apk`, `.heic` or `.amr` file that
   must be reported as unsupported.
7. Encoding edge cases (windows-1256 / ISO-8859-6 Arabic exports).

Each item should be answered by importing the real archive and copying the
measured numbers from **Import review** into the table above. Until then, no
claim of real-corpus compatibility is made anywhere in this project.
