# Parser specification and compatibility matrix

## 1. Boundary patterns

`core/tokenizer.ts` defines an ordered list of timestamp prefixes. Each pattern
reports a stable id, a family and a clock, and exposes a **shape** string that
is safe to show in the UI because it contains no user content.

| id | family | clock | shape |
| --- | --- | --- | --- |
| `bracketed-12h` | generic | 12h | `[D/M/YY, H:MM:SS AM/PM] Sender: message` |
| `bracketed-24h-seconds` | generic | 24h | `[DD/MM/YYYY, HH:MM:SS] Sender: message` |
| `bracketed-24h` | generic | 24h | `[DD/MM/YYYY, HH:MM] Sender: message` |
| `dash-12h` | generic | 12h | `D/M/YY, H:MM AM/PM - Sender: message` |
| `dash-24h` | generic | 24h | `DD/MM/YYYY, HH:MM - Sender: message` |
| `plain-24h` | generic | 24h | `DD/MM/YYYY, HH:MM Sender: message` |

Supported date separators include `/`, `.` and `-`. Invisible characters (U+FEFF,
U+200E, U+200F, U+2066–U+2069) are stripped before matching and their removal
is recorded as a per-message diagnostic.

A cheap pre-filter (`couldBeHeader`) skips lines that cannot start with `[` or a
digit, which keeps scanning of very large exports linear.

The same header layout can occur on different devices. A leading direction control or space does not prevent matching. ASCII digits, optional seconds, a comma, an Arabic comma or a spacing delimiter are supported. A complete timestamp-looking line inside pasted text can still look like a new message. Use the source-line view to check such cases.

## 2. Staged pipeline

```
1  decode            BOM / strict UTF-8 / windows-1252 / UTF-16 fallback, evidence recorded
2  tokenize          per-line boundary match, remainder preserved
3  boundaries        header starts a record; anything else is a continuation
4  continuations     appended with their line breaks, empty lines preserved
5  timestamps        date + time + meridiem -> wall-clock ISO, precision, diagnostics
6  senders           split at the first ": " with plausibility guards
7  system events     rule table, group scope vs message scope, actor extraction
8  attachments       <attached: X>, "X (file attached)", bare filename, "… omitted"
9  normalization     ids, participants, types, line ranges
10 validation        diagnostics, unparsed blocks, ambiguity counts
```

## 3. Sender extraction and its guards

`splitSender()` takes the text after the timestamp and splits at the first
`": "`. Guards:

- no delimiter → match known notices only and preserve other wording as unattributed text
- empty sender token → not confident
- sender token longer than 60 characters → not confident (usually a sentence)
- sender token containing membership/settings vocabulary
  (`created group`, `changed the`, `added`, `removed`, `joined`, `left the`,
  `missed voice`, `end-to-end encrypted`, `security code`, `deleted this
  message`, `this group`, …) → treated as a group event even when a colon exists

Group-scope rules are tested against the whole remainder, and they classify the
line as a system event only when the split is not confident or the sender token
itself reads like an event. A confidently split `Sender: body` line stays a normal
message even if its body ends like a group event (`Bob: I think she left`). This
was a defect before improvement Phase 2 and is covered by regression tests.

Bodies containing colons and times (`Meet at 12:30 tomorrow`) parse correctly
because only the first delimiter is used. This is covered by a test.

## 4. System and group events

| id | scope | example phrasing | actor extracted |
| --- | --- | --- | --- |
| `e2e-notice` | group | Messages and calls are end-to-end encrypted… | no |
| `created-group` | group | X created group "Name" | yes |
| `added-participant` | group | X added +NN … | yes |
| `joined-link` | group | X joined using this group's invite link | yes |
| `left-group` | group | X left | yes |
| `removed-participant` | group | X removed Y | yes |
| `changed-subject` / `-icon` / `-description` / `-settings` | group | X changed the subject from … | yes |
| `changed-number` | group | X changed their phone number to … | yes |
| `made-admin` / `now-admin` | group | X made Y admin / You're now an admin | partial |
| `group-closed` | group | This group was closed | no |
| `missed-voice-call` / `missed-video-call` | message | Missed voice call | sender kept |
| `deleted-message` | message | You deleted this message | sender kept |
| `security-code` | message | Your security code with X changed | sender kept |
| `muted` | message | You muted notifications | sender kept |

Group-scope events without a sender render as centered chips. Message-scope
events keep their sender and alignment, and are flagged `isSystemEvent` so
exports and filters can treat them separately. Every classification appends a
`Classified as "<label>"` diagnostic to the record, so the decision is
inspectable in the UI and in JSON.

## 5. Timestamps and source coverage

`core/calendar.ts` validates the Gregorian date, clock, seconds and meridiem. A two-digit year uses the 1970 pivot. Years 00–69 map to 2000–2069 and 70–99 to 1970–1999. Every such expansion has a diagnostic. All arithmetic uses the written wall clock.

The parser checks all distinct dates for evidence. A year-first date or an equal day and month can resolve independently. For day-first and month-first dates, one unambiguous order can resolve other rows with the same layout. If the evidence conflicts or both interpretations remain possible, Import review compares them. For `03/04/2025` the alternatives are **3 April 2025** and **4 March 2025**. A date impossible under a confirmed order stays invalid. Invalid and uncertain records stay in source order, without calendar keys.

The line model splits CRLF, LF or CR. Ranges are one-based and inclusive. Blank lines inside a message remain continuations. An empty prefix or the final line break is explained as a separator. A nonblank preamble and recognizable damaged header blocks remain unparsed, with the complete decoded text available in review. Unsupported lines can still be continuations. The original message action exposes all decoded lines, including directions and whitespace. Explicit edits and deletions keep their wording and carry a marker.

## 6. Attachment references

| Source pattern | Result |
| --- | --- |
| `<attached: FILE.ext>` (iOS) | `source: explicit`, filename kept, status resolved by association |
| `FILE.ext (file attached)` (Android/iOS) | `source: explicit` |
| body is exactly `FILE.ext` with a media extension | `source: inferred` + diagnostic |
| `<Media omitted>`, `image omitted`, `video omitted`, `sticker omitted`, `GIF omitted`, `audio omitted`, `voice note omitted`, `document omitted`, `contact card omitted`, `location omitted` | `source: omitted-marker`, `status: omitted`, category from the marker, no automatic match |

Categories come from the extension and are corrected by the file signature
during association. `STI-*.webp` and `*sticker*.webp` are classified as
stickers. Remaining caption text is preserved as the message body.

## 7. Association

1. After parsing, group confirmed transcripts and eligible files by source archive and nested ZIP. If several folders hold transcripts in a container, assign a file to the closest enclosing transcript folder. Transcripts in one folder share that pool. An unrelated text note creates no new boundary.
2. Preserve the written reference. For comparison, normalize Unicode to NFC and treat slash and backslash as separators. Case and accents matter. A path must match the container-relative or transcript-relative path. Conflicting paths remain ambiguous. A bare name must be unique in the scoped pool.
3. An unnamed omission stays `omitted`. A named file without a match is `missing`. Two or more matches are `ambiguous`, even if sizes or checksums coincide. Exactly one match records the path, category, MIME type, size and link method. A signature can correct the category inferred from the transcript.
4. A linked file is `matched` when a preview can be attempted. A format without a renderer or a failed decode produces `unsupported` while retaining the original bytes. Active content is never rendered.
5. Manual links select an eligible file from the same scope or a separately supplied file. Undo re-evaluates the original reference. The reader retains the original lines and caption. Local choices are session-only.

Archive usage counts unique eligible source files. A file linked anywhere has priority over an unresolved candidate. A candidate still awaiting a choice has priority over an unused file. Device additions count as linked references and stay outside the original inventory.

## 8. Compatibility matrix

**Synthetic only.** Verified rows have generated tests in `tests/unit/core.test.ts` or `tests/unit/transcript.test.ts`. Device labels name reference scenarios only. Every physical-device comparison is still pending.

| Export shape | Status |
| --- | --- |
| Android `[DD/MM/YYYY, HH:MM:SS] Sender: body` (group, with media) | verified |
| Android `DD/MM/YYYY, HH:MM - Sender: body` (no media) | verified |
| Android multiline continuation lines | verified |
| Android group membership events with actor names | verified |
| Android `<Media omitted>` and `image/video/sticker/GIF/audio omitted` | verified |
| Android `X (file attached)` for jpg / mp4 / webp sticker / opus | verified |
| iOS `[M/D/YY, H:MM:SS AM/PM] Sender: body` (direct, with media) | verified |
| iOS `<attached: FILE>` | verified |
| iOS message-level `Missed voice call`, `You deleted this message` | verified |
| iOS two-digit year pivot | verified |
| UTF-8 BOM, UTF-16LE, windows-1252 decoding | verified |
| Nested ZIP archives, duplicate filenames, unsafe paths | verified |
| Bodies containing colons/times, names containing apostrophes and spaces | verified |
| Right-to-left bodies | mixed Urdu, Arabic and English tested synthetically |
| iOS `Message.txt` naming, Android `_chat.txt` naming | used for candidate ranking and titles only |
| Hour-only or non-standard regional timestamps | unsupported, review original lines for continuations or unparsed blocks |
| Exports that mix date conventions inside one file | conflicts flagged, ambiguous dates left unresolved |
| iPhone selected media, direct and group | synthetic references plus omission markers |
| WhatsApp Web, text-only ZIP for a date range | synthetic import, owner-confirmed origin and partial scope, save and restore |
| WhatsApp Business / community / channel exports | **unverified** - no sample available |
| `.zip` produced by third-party backup tools | **unverified** |

### Real-data verification status

The public fixtures in `tests/fixtures/samples.ts` are invented structural examples. They establish behavior for the included patterns. There is no general guarantee for every locale or exporting client. To investigate an unrecognized file, compare it on the owner's device using the [private procedure](PRIVATE_COMPARISON.md). Reproduce the structure with invented content before filing a report.

Plain hyphens are used for project prose. The parser still recognizes supported Unicode dash variants at message boundaries. A punctuation cleanup of the project must never rewrite message bodies or original lines. Capture the separator in tests with a Unicode escape when needed.
