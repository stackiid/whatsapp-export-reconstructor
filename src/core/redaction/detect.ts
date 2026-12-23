/**
 * Pattern finders used by redaction. They only locate candidates; the user decides
 * what is redacted by switching a rule on and reviewing the preview. Nothing here
 * decides that content is sensitive on its own.
 *
 * These finders are heuristics. They will miss nicknames, misspellings, numbers
 * written in words and addresses, and they can over-match long digit runs such as
 * order numbers. The preview exists so the user can see both.
 */

export type Range = [number, number];

const NOT_ALNUM_BEFORE = "(?<![\\p{L}\\p{N}]|\\d[.,])";
const NOT_ALNUM_AFTER = "(?![\\p{L}\\p{N}]|[.,]\\d)";

const PHONE_CANDIDATE = new RegExp(`${NOT_ALNUM_BEFORE}\\+?\\(?\\d[\\d\\s()\\-]{5,}\\d${NOT_ALNUM_AFTER}`, "gu");
/** YYYYMMDD or YYYYMMDDHHMMSS written without separators, as in WhatsApp media file names. */
const COMPACT_DATE = /^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])?(?:[0-5]\d){0,2}$/;
const DATE_INSIDE = /\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;

export function findPhones(text: string): Range[] {
  const out: Range[] = [];
  for (const match of text.matchAll(PHONE_CANDIDATE)) {
    const value = match[0];
    const digits = value.replace(/\D/g, "").length;
    if (digits < 7 || digits > 15) continue;
    if (DATE_INSIDE.test(value)) continue;
    if (COMPACT_DATE.test(value.replace(/\D/g, "")) && !/[\s()+-]/.test(value)) continue;
    const start = match.index ?? 0;
    // Trim trailing separators the pattern may have kept around a closing parenthesis.
    out.push([start, start + value.length]);
  }
  return out;
}

export function findEmails(text: string): Range[] {
  const out: Range[] = [];
  for (const match of text.matchAll(EMAIL)) {
    const start = match.index ?? 0;
    out.push([start, start + match[0].length]);
  }
  return out;
}

/** Scripts written without spaces between words: boundary checks would hide real matches. */
const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Hangul}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

export function needsBoundary(needle: string): boolean {
  return !UNSPACED_SCRIPT.test(needle);
}

const ALNUM = /[\p{L}\p{N}]/u;

function charBefore(text: string, index: number): string {
  if (index <= 0) return "";
  const code = text.charCodeAt(index - 1);
  if (code >= 0xdc00 && code <= 0xdfff && index >= 2) return text.slice(index - 2, index);
  return text[index - 1];
}

function charAt(text: string, index: number): string {
  return index >= text.length ? "" : String.fromCodePoint(text.codePointAt(index) ?? 0x20);
}

/** True when the characters on both sides of [start, end) are not letters or digits. */
export function isBoundary(text: string, start: number, end: number): boolean {
  const prev = charBefore(text, start);
  const next = charAt(text, end);
  return !(prev && ALNUM.test(prev)) && !(next && ALNUM.test(next));
}

/** Name tokens worth redacting on their own: letters only, at least 3 characters (or any length for unspaced scripts). */
export function nameParts(displayName: string): string[] {
  const tokens = displayName
    .split(/[\s,.;:()[\]{}"'“”‘’\-\u2013-\u2014_/\\|+@#]+/u)
    .map((t) => t.trim())
    .filter(Boolean);
  const out = new Set<string>();
  for (const t of tokens) {
    if (/^\d+$/.test(t)) continue;
    if (UNSPACED_SCRIPT.test(t) ? t.length >= 2 : [...t].length >= 3) out.add(t);
  }
  return [...out];
}
