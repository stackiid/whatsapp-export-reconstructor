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
  family: "generic";
  clock: "12h" | "24h";
  bracketed: boolean;
  /** Human-readable shape, safe to show in the UI (contains no user content). */
  shape: string;
  re: RegExp;
}

export const BOUNDARY_PATTERNS: BoundaryPattern[] = [
  {
    id: "bracketed-12h",
    family: "generic",
    clock: "12h",
    bracketed: true,
    shape: "[D/M/YY, H:MM:SS AM/PM] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE})(?:[,،]\s*|\s+)(${TIME})\s*(${MERIDIEM})\s*\]\s*`),
  },
  {
    id: "bracketed-24h-seconds",
    family: "generic",
    clock: "24h",
    bracketed: true,
    shape: "[DD/MM/YYYY, HH:MM:SS] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE})(?:[,،]\s*|\s+)(\d{1,2}:\d{2}:\d{2})\s*\]\s*`),
  },
  {
    id: "bracketed-24h",
    family: "generic",
    clock: "24h",
    bracketed: true,
    shape: "[DD/MM/YYYY, HH:MM] Sender: message",
    re: new RegExp(String.raw`^\[\s*(${DATE})(?:[,،]\s*|\s+)(${TIME})\s*\]\s*`),
  },
  {
    id: "dash-12h",
    family: "generic",
    clock: "12h",
    bracketed: false,
    shape: "D/M/YY, H:MM AM/PM - Sender: message",
    re: new RegExp(String.raw`^(${DATE})(?:[,،]\s*|\s+)(${TIME})\s*(${MERIDIEM})\s*[-\u2013-\u2014]\s*`),
  },
  {
    id: "dash-24h",
    family: "generic",
    clock: "24h",
    bracketed: false,
    shape: "DD/MM/YYYY, HH:MM - Sender: message",
    re: new RegExp(String.raw`^(${DATE})(?:[,،]\s*|\s+)(${TIME})\s*[-\u2013-\u2014]\s*`),
  },
  {
    id: "plain-24h",
    family: "generic",
    clock: "24h",
    bracketed: false,
    shape: "DD/MM/YYYY, HH:MM Sender: message",
    re: new RegExp(String.raw`^(${DATE})(?:[,،]\s*|\s+)(${TIME})\s+`),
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
  const start = /^[\s\u200e\u200f\ufeff\u2066-\u2069]*/.exec(line)![0].length;
  const trimmed = line.slice(start);
  const clean = stripDirectionalMarks(trimmed);
  const hadDirectionalMarks = clean !== trimmed || start !== line.length - line.trimStart().length;

  for (const pattern of BOUNDARY_PATTERNS) {
    const m = pattern.re.exec(clean);
    if (!m) continue;
    // Prefix lengths on the cleaned line differ when an export includes bidi controls.
    let offset = start;
    if (clean === trimmed) offset += m[0].length;
    else {
      let matched = 0;
      while (matched < m[0].length && offset < line.length) {
        if (stripDirectionalMarks(line[offset])) matched++;
        offset++;
      }
    }
    const remainder = stripDirectionalMarks(line.slice(offset));
    return {
      matched: true,
      pattern,
      dateRaw: m[1],
      timeRaw: m[2],
      meridiem: m[3],
      remainder,
      remainderOffset: offset,
      hadDirectionalMarks,
      sourceLine: line,
    };
  }
  return { matched: false, text: clean, hadDirectionalMarks };
}

/** Cheap pre-filter used when scanning very large exports. */
export function couldBeHeader(line: string): boolean {
  return /^[\s\u200e\u200f\ufeff\u2066-\u2069]*(?:\[|[0-9])/.test(line);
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

const SENDER_RE = /^(.{1,80}?):(?:[ \t\u00a0]|$)/;
const COMPACT_SENDER = /^([^:]{1,80}):(?=\S)/;

export function splitSender(remainder: string): SenderSplit {
  const match = SENDER_RE.exec(remainder) ?? COMPACT_SENDER.exec(remainder);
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
