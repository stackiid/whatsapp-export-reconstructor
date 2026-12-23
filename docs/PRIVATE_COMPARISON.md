# Private comparison guide

The [blank template](device-comparison.html) is included in the source ZIP. Make a separate local copy before entering data. Keep all filled forms and saved PDFs outside the repository. The form opens in a browser without a server, makes no requests and does not save entries automatically. Select **Print or save PDF** before closing.

## What to compare

Use an export you own or have permission to inspect. No real exports are required to run the project or the synthetic tests. Keep the inputs, screenshots, names, numbers, dates, paths, media and completed comparison private. Never include them in the public repository or a bug report. The table below can also be copied into an offline note.

| Case | Origin | Chat | Media or scope |
| --- | --- | --- | --- |
| A01 | Android | Direct | None |
| A02 | Android | Direct | Included |
| A03 | Android | Group | None |
| A04 | Android | Group | Included |
| I05 | iPhone | Direct | None |
| I06 | iPhone | Direct | Included |
| I07 | iPhone | Direct | Selected |
| I08 | iPhone | Group | None |
| I09 | iPhone | Group | Included |
| I10 | iPhone | Group | Selected |
| W11 | WhatsApp Web | Date range | Text-only ZIP |

1. Record the app version, locale, written date order and whether the export is partial. Keep unknown values unknown.
2. Compare the exported text with the displayed messages. Count timestamped records including notices. Count continuations as part of their record. Compare senders, ordering, clock precision, blank lines, captions, markers and the first and last records.
3. Check **Original text** on sample messages. Account for every decoded line exactly once across message ranges, separators and unparsed blocks. A matching message count alone cannot establish fidelity.
4. Record both counts, the unparsed line count and a description of any pattern that differs. For ambiguous dates, check the source order before review and the day buckets after applying a known convention. Compare selected attachments against the exported subset.
5. Mark the result pending, matched, different or blocked. Document unknown formats as newly generated synthetic patterns before adding tests. Never derive public examples from a private chat by changing only names.

## Visual comparison

Use an invented conversation for public screenshots. When comparing your own data privately, select the same participant, window of messages and theme. Compare line breaks, the scale of tall photos, sticker padding, time placement and caption wrapping. Test one phone PNG and one web PNG. A change in font metrics or device width can legitimately change wrapping.

Record the browser family, OS, logical page dimensions, scale, media switches and source coverage. Keep the original and the reconstruction clearly labelled and separate. Record missing source information as unknown. Do not infer delivery state from an exported image.
