/**
 * Text decoding for exported conversation files.
 *
 * WhatsApp exports are normally UTF-8, but real archives in the wild also show
 * UTF-16 with BOM (some iOS/Android transfer tools) and windows-1252 fallbacks.
 * The decoder records evidence for every decision and reports lossy decoding
 * instead of silently replacing bytes.
 */

import type { DecodedText } from "./types";

const INVISIBLE = /[\u200e\u200f\ufeff\u2066-\u2069]/g;

export function stripDirectionalMarks(input: string): string {
  return input.replace(INVISIBLE, "");
}

export function hasDirectionalMarks(input: string): boolean {
  return INVISIBLE.test(input);
}

export function decodeTextBytes(bytes: Uint8Array): DecodedText {
  const evidence: string[] = [];

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    evidence.push("UTF-8 byte order mark present");
    const text = new TextDecoder("utf-8").decode(bytes.subarray(3));
    return { text, encoding: "utf-8-bom", evidence, lossy: false };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    evidence.push("UTF-16LE byte order mark present");
    const text = new TextDecoder("utf-16le").decode(bytes.subarray(2));
    return { text, encoding: "utf-16le", evidence, lossy: false };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    evidence.push("UTF-16BE byte order mark present");
    const text = new TextDecoder("utf-16be").decode(bytes.subarray(2));
    return { text, encoding: "utf-16be", evidence, lossy: false };
  }

  // Strict UTF-8 first: this is the only encoding claimed without fallback risk.
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    evidence.push("Strict UTF-8 decode succeeded with no invalid byte sequences");
    return { text, encoding: "utf-8", evidence, lossy: false };
  } catch {
    evidence.push("Strict UTF-8 decode failed on at least one byte sequence");
  }

  const heuristics = scoreLegacyEncoding(bytes);
  if (heuristics.best === "windows-1252") {
    const text = new TextDecoder("windows-1252").decode(bytes);
    evidence.push("Byte patterns matched windows-1252 punctuation and accented ranges");
    return { text, encoding: "windows-1252", evidence, lossy: true };
  }
  if (heuristics.best === "iso-8859-6") {
    try {
      const text = new TextDecoder("iso-8859-6").decode(bytes);
      evidence.push("Byte patterns matched an Arabic single-byte range");
      return { text, encoding: "iso-8859-6", evidence, lossy: true };
    } catch {
      evidence.push("iso-8859-6 decoder unavailable in this browser");
    }
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  evidence.push("Fell back to lenient UTF-8; invalid bytes became U+FFFD replacement characters");
  return { text, encoding: "utf-8 (lenient)", evidence, lossy: true };
}

function scoreLegacyEncoding(bytes: Uint8Array): { best: "windows-1252" | "iso-8859-6" | "none" } {
  const limit = Math.min(bytes.length, 200_000);
  let cp1252 = 0;
  let arabic = 0;
  for (let i = 0; i < limit; i += 1) {
    const b = bytes[i];
    if (b >= 0x80 && b <= 0x9f) cp1252 += 1; // smart quotes / dashes only exist in windows-1252
    if (b >= 0xc0 && b <= 0xff) cp1252 += 1;
    if (b >= 0xac && b <= 0xf2) arabic += 1;
  }
  if (cp1252 > arabic && cp1252 > 0) return { best: "windows-1252" };
  if (arabic > 0) return { best: "iso-8859-6" };
  return { best: "none" };
}

/** Unicode-aware comparison key: case folded, diacritics removed, marks stripped. */
export function normalizeForKey(input: string): string {
  return stripDirectionalMarks(input)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
