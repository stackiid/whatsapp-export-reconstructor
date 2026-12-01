/**
 * Line tokenizer: recognizes message-boundary prefixes without one giant regex.
 *
 * Shared by detection (to score formats) and the parser (to split records), so
 * both always agree about what a message boundary is.
 */

import { stripDirectionalMarks } from "./decoding";

const DATE = String.raw`\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}`;
const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
const MERIDIEM = String.raw`(?:[AaPp](?:\s?\.\s?[Mm]\s?\.?|[Mm]\.?))`;

export interface BoundaryPattern {
  id: string;
  family: "android" | "ios" | "generic";
  clock: "12h" | "24h";
  bracketed: boolean;
  /** Human-readable shape, safe to show in the UI (contains no user content). */
  shape: string;
  re: RegExp;
}

export const BOUNDARY_PATTERNS: BoundaryPattern[] = [
  {
    id: "bracketed-12h",
    family: "ios",
    clock: "12h",
    bracketed: true,
    shape: "[D/M/YY, H:MM:SS AM/PM] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE}),\s*(${TIME})\s*(${MERIDIEM})\s*\]\s*`),
  },
  {
    id: "bracketed-24h-seconds",
    family: "android",
    clock: "24h",
    bracketed: true,
    shape: "[DD/MM/YYYY, HH:MM:SS] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE}),\s*(\d{1,2}:\d{2}:\d{2})\s*\]\s*`),
  },
  {
    id: "bracketed-24h",
    family: "android",
    clock: "24h",
    bracketed: true,
    shape: "[DD/MM/YYYY, HH:MM] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE}),\s*(${TIME})\s*\]\s*`),
  },
  {
    id: "dash-12h",
    family: "ios",
    clock: "12h",
    bracketed: false,
    shape: "D/M/YY, H:MM AM/PM - Sender: message",
    re: new RegExp(String.raw`^(${DATE}),\s*(${TIME})\s*(${MERIDIEM})\s*[-–—]\s*`),
  },
  {
    id: "dash-24h",
    family: "android",
    clock: "24h",
    bracketed: false,
    shape: "DD/MM/YYYY, HH:MM - Sender: message",
    re: new RegExp(String.raw`^(${DATE}),\s*(${TIME})\s*[-–—]\s*`),
  },
  {
    id: "plain-24h",
    family: "generic",
    clock: "24h",
    bracketed: false,
    shape: "DD/MM/YYYY, HH:MM Sender: message",
    re: new RegExp(String.raw`^(${DATE}),\s*(${TIME})\s+`),
  },
];

export interface BoundaryMatch {
  matched: true;
  pattern: BoundaryPattern;
  dateRaw: string;
  timeRaw: string;
  meridiem?: string;
  /** Text after the timestamp prefix, marks preserved. */
  remainder: string;
  remainderOffset: number;
  hadDirectionalMarks: boolean;
  sourceLine: string;
}

export type LineToken = BoundaryMatch | { matched: false; text: string; hadDirectionalMarks: boolean };

export function tokenizeLine(line: string): LineToken {
  const clean = stripDirectionalMarks(line);
  const hadDirectionalMarks = clean !== line;

  for (const pattern of BOUNDARY_PATTERNS) {
    const m = pattern.re.exec(clean);
    if (!m) continue;
    const remainder = clean.slice(m[0].length);
    return {
      matched: true,
      pattern,
      dateRaw: m[1],
      timeRaw: m[2],
      meridiem: m[3],
      remainder,
      remainderOffset: m[0].length,
      hadDirectionalMarks,
      sourceLine: line,
    };
  }
  return { matched: false, text: clean, hadDirectionalMarks };
}

/** Cheap pre-filter used when scanning very large exports. */
export function couldBeHeader(line: string): boolean {
  const first = line.charCodeAt(0);
  // '[' (0x5b) or a digit
  return first === 0x5b || (first >= 48 && first <= 57);
}

/**
 * Sender/body split. Kept separate from the timestamp tokenizer so that names
 * containing punctuation, spaces, emoji or phone numbers survive intact.
 */
export interface SenderSplit {
  sender?: string;
  body: string;
  confident: boolean;
  reason?: string;
}

const SENDER_RE = /^([^:]{1,80}):\s?/;

export function splitSender(remainder: string): SenderSplit {
  const match = SENDER_RE.exec(remainder);
  if (!match) {
    return { body: remainder, confident: false, reason: "no sender delimiter found" };
  }
  const candidate = match[1].trim();
  if (candidate.length === 0) {
    return { body: remainder.slice(match[0].length), confident: false, reason: "empty sender token" };
  }
  if (candidate.length > 60) {
    return { body: remainder, confident: false, reason: "sender token unusually long" };
  }
  return { sender: candidate, body: remainder.slice(match[0].length), confident: true };
}
