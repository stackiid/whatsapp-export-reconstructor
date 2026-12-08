/**
 * File-name safety for anything written to a download or a ZIP entry.
 *
 * Imported names are untrusted. This removes path separators, control characters,
 * bidirectional override characters (which can make "photo\u202Egpj.exe" look like
 * "photoexe.jpg"), characters Windows rejects, reserved device names, and trailing
 * dots or spaces, then limits the length while keeping a short extension.
 */

const BIDI_AND_INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufff9-\ufffb]/g;
const WINDOWS_FORBIDDEN = /[<>:"/\\|?*]/g;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

export function safeDownloadName(name: string, fallback = "file", maxLength = 120): string {
  let cleaned = (name ?? "")
    .normalize("NFC")
    .replace(BIDI_AND_INVISIBLE, "")
    .replace(WINDOWS_FORBIDDEN, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "");
  if (!cleaned || RESERVED.test(cleaned)) cleaned = cleaned ? `_${cleaned}` : fallback;
  if (cleaned.length > maxLength) {
    const dot = cleaned.lastIndexOf(".");
    const ext = dot > 0 && cleaned.length - dot <= 12 ? cleaned.slice(dot) : "";
    cleaned = `${cleaned.slice(0, maxLength - ext.length)}${ext}`;
  }
  return cleaned || fallback;
}
