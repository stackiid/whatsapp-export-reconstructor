# Parser specification and compatibility matrix

## 1. Boundary patterns

`core/tokenizer.ts` defines an ordered list of timestamp prefixes. Each pattern
reports a stable id, a family and a clock, and exposes a **shape** string that
is safe to show in the UI because it contains no user content.

| id | family | clock | shape |
| --- | --- | --- | --- |
| `bracketed-12h` | ios | 12h | `[D/M/YY, H:MM:SS AM/PM] Sender: message` |
| `bracketed-24h-seconds` | android | 24h | `[DD/MM/YYYY, HH:MM:SS] Sender: message` |
| `bracketed-24h` | android | 24h | `[DD/MM/YYYY, HH:MM] Sender: message` |
| `dash-12h` | ios | 12h | `D/M/YY, H:MM AM/PM - Sender: message` |
| `dash-24h` | android | 24h | `DD/MM/YYYY, HH:MM - Sender: message` |
| `plain-24h` | generic | 24h | `DD/MM/YYYY, HH:MM Sender: message` |

Date separators accepted: `/`, `.` and `-`. Invisible characters (U+FEFF,
U+200E, U+200F, U+2066–U+2069) are stripped before matching and their removal
is recorded as a per-message diagnostic.

A cheap pre-filter (`couldBeHeader`) skips lines that cannot start with `[` or a
digit, which keeps scanning of very large exports linear.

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

- no colon at all → not confident → treated as a system event with a diagnostic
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

## 5. Timestamp resolution

`resolveTimestamp(dateRaw, timeRaw, meridiem, dateOrder)`:

- `YYYY/MM/DD`, `DD/MM/YYYY`, `MM/DD/YYYY` layouts supported; anything else is
  left unparsed with a diagnostic (never guessed).
- two-digit years use a documented 1970 pivot (`00–69 → 2000s`, `70–99 → 1900s`)
  and always add a diagnostic.
- calendar validation rejects month > 12, day > days-in-month, hour > 23.
- if the selected order is impossible but the swap is valid, the swap is used
  **and** a diagnostic naming both conventions is attached — never silent.
- if neither is valid, `timestampIso` stays `undefined`, precision is `unknown`,
  and `rawTimestamp` is preserved for display.
- meridiem handling covers 12 AM → 00 and 12 PM → 12.

Date-order detection (`core/detection.ts`) counts components above 12 across up
to 800 samples. Ambiguity (no component above 12 anywhere) sets
`dateOrderAmbiguous: true`, confidence `low`, and surfaces a banner in Import
review and a warning in Search and Export.

## 6. Attachment references

| Source pattern | Result |
| --- | --- |
| `<attached: FILE.ext>` (iOS) | `source: explicit`, filename kept, status resolved by association |
| `FILE.ext (file attached)` (Android/iOS) | `source: explicit` |
| body is exactly `FILE.ext` with a media extension | `source: inferred` + diagnostic |
| `<Media omitted>`, `image omitted`, `video omitted`, `sticker omitted`, `GIF omitted`, `audio omitted`, `voice note omitted`, `document omitted`, `contact card omitted`, `location omitted` | `source: omitted-marker`, `status: missing`, category from the word, never matched to a file |

Categories come from the extension and are corrected by the file signature
during association. `STI-*.webp` and `*sticker*.webp` are classified as
stickers. Remaining caption text is preserved as the message body.

## 7. Association

`core/associate.ts` builds an index of usable media entries by Unicode-folded
basename, then for each named reference:

1. exact normalized basename match
2. otherwise a path-suffix match (media stored in subfolders)
3. no candidate → `missing` with the reason "no file with this name exists in the archive"
4. one candidate → `matched`, `originalPath`, size and mime copied from the entry
5. several candidates, equal size → first occurrence used, diagnostic recorded
6. several candidates, different sizes → `ambiguous`, still shown, never hidden
7. signature category disagrees with the reference → signature wins + diagnostic
8. active content or a mime with no browser renderer → `unsupported` (download still offered)

Files never referenced by any message are returned as `unreferenced` and listed
in the gallery and import review rather than being attached to a plausible
message.

## 8. Compatibility matrix

Verified means: covered by an automated test in `tests/unit/core.test.ts`.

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
| Right-to-left bodies | implemented (marks stripped, text preserved) — **not** covered by a fixture yet |
| iOS `Message.txt` naming, Android `_chat.txt` naming | used as detection evidence; verified by unit test for `_chat.txt` titles |
| Hour-only or non-standard regional timestamps | **not implemented**; reported as unparsed rather than guessed |
| Exports that mix date conventions inside one file | detected, flagged ambiguous, first convention applied with per-message diagnostics |
| WhatsApp Business / community / channel exports | **unverified** — no sample available |
| `.zip` produced by third-party backup tools | **unverified** |

### Real-data verification status

The reference archive supplied with the brief (`Chats.zip`) was **not present**
in this build environment: a filesystem search of the session sandbox returned
no such file. Therefore:

- no claim is made that a specific real corpus has been parsed here;
- the fixtures in `tests/fixtures/samples.ts` are **structural samples** of the
  publicly documented export shapes, explicitly labelled as such, and contain no
  real person's data;
- the first task against a real archive is the checklist in
  `docs/reports/archive-inspection-report.md`, whose results should be pasted
  back into this matrix.
