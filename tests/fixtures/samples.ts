/**
 * TEST FIXTURES — READ THIS BEFORE USING THEM.
 *
 * These are STRUCTURAL SAMPLES of the publicly documented WhatsApp export line
 * shapes. They are NOT taken from any user's archive: the reference archive
 * supplied for this project (`Chats.zip`) was not present in the build
 * environment, so no fixture here can claim to be derived from it.
 *
 * Names, numbers and message text are synthetic and carry no real person's
 * data. Their only purpose is to lock in parser behavior for the line shapes
 * WhatsApp produces:
 *
 *   Android, media included, group chat
 *     [DD/MM/YYYY, HH:MM:SS] Sender: body
 *     FILE.jpg (file attached)
 *     <Media omitted>
 *     Sender added +NN NNN NNNNNN
 *
 *   iOS, media included, direct chat
 *     [M/D/YY, H:MM:SS AM] Sender: body
 *     <attached: FILE.pdf>
 *     image omitted
 *     Sender: Missed voice call
 *
 * Real-data verification against an actual export corpus is tracked as an open
 * item in docs/reports/phase-report.md.
 */

/** Android export, group chat, media included. Invisible U+200E marks included where WhatsApp puts them. */
export const ANDROID_GROUP_SAMPLE = [
  "[12/05/2024, 09:41:22] Messages and calls are end-to-end encrypted. No one outside of this group can read or listen to them. Tap to learn more.",
  "[12/05/2024, 09:41:25] Alice Nakamura: \u200eIMG-20240512-WA0001.jpg (file attached)",
  "[12/05/2024, 09:42:03] Bob: Morning",
  "This is a second line of the same message",
  "and a third.",
  "[12/05/2024, 09:43:11] Alice Nakamura: \u200e<Media omitted>",
  "[13/05/2024, 21:07:00] Carol O'Doherty: \u200eVID-20240513-WA0004.mp4 (file attached)",
  "[13/05/2024, 21:07:30] Bob: \u200eSTI-20240513-WA0005.webp (file attached)",
  "[13/05/2024, 21:09:02] Alice Nakamura added +44 7700 900123",
  "[13/05/2024, 21:10:44] Carol O'Doherty: \u200ePTT-20240513-WA0006.opus (file attached)",
  "[13/05/2024, 21:11:09] Bob: Meet at 12:30 tomorrow",
].join("\n");

/** iOS export, direct chat, media included, 12-hour clock, two-digit year. */
export const IOS_DIRECT_SAMPLE = [
  "[5/12/24, 9:41:22 AM] Dana Reyes: \u200eIMG-20240512-WA0001.jpg (file attached)",
  "[5/12/24, 9:42:10 AM] Sam Whitfield: <attached: report-final.pdf>",
  "[5/12/24, 9:42:55 AM] Dana Reyes: \u200eimage omitted",
  "[5/13/24, 8:03:07 PM] Sam Whitfield: Ok thanks",
  "[5/13/24, 8:03:20 PM] Dana Reyes: Missed voice call",
].join("\n");

/** Android export, no media, older dash format without seconds. */
export const ANDROID_DASH_SAMPLE = [
  "12/05/2024, 09:41 - Alice Nakamura: Hello",
  "12/05/2024, 09:42 - Bob: image omitted",
  "12/05/2024, 09:43 - Alice Nakamura: You deleted this message",
].join("\n");

/** Body text used to prove imported content can never become markup. */
export const HOSTILE_BODY_SAMPLE = [
  '[12/05/2024, 09:41:22] Mallory: <img src=x onerror="alert(1)">',
  "[12/05/2024, 09:42:00] Mallory: <script>steal()</script> & \"quoted\" 'text'",
  '[12/05/2024, 09:43:00] Mallory: <svg onload="pwn()"></svg>',
].join("\n");

/** Minimal valid JPEG (magic bytes + filler) used for signature tests. */
export function fakeJpeg(size = 512): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x41);
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return bytes;
}

export function fakeMp4(size = 512): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x42);
  bytes.set([0x00, 0x00, 0x00, 0x18], 0);
  bytes.set([0x66, 0x74, 0x79, 0x70], 4); // ftyp
  bytes.set([0x6d, 0x70, 0x34, 0x32], 8); // mp42
  return bytes;
}

export function fakeWebp(size = 512): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x43);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X (often animated)
  return bytes;
}

export function fakeOggOpus(size = 512): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x44);
  bytes.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
  return bytes;
}

export function fakePdf(size = 512): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x45);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0); // %PDF-
  return bytes;
}

/** Smallest possible JPEG payload accepted by the PDF writer test. */
export function tinyJpeg(): Uint8Array {
  const bytes = new Uint8Array(64).fill(0x00);
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  bytes.set([0xff, 0xd9], 62);
  return bytes;
}
