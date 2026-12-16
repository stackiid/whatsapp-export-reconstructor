/**
 * Format detection: platform, clock, date convention, encoding, media presence
 * and conversation kind.
 *
 * Detection reports confidence plus machine-readable evidence. When the
 * evidence cannot decide a date order, the result is flagged ambiguous and the
 * UI asks the user. Ambiguity is never resolved silently.
 */

import type {
  ClockFormat,
  Confidence,
  ConversationKind,
  DateOrder,
  DetectionResult,
  Platform,
} from "./types";
import { dateOptions } from "./calendar";
import { BOUNDARY_PATTERNS, couldBeHeader, tokenizeLine } from "./tokenizer";

const SAMPLE_LIMIT = 4000;

interface PatternScore {
  patternId: string;
  family: "android" | "ios" | "generic";
  clock: "12h" | "24h";
  shape: string;
  hits: number;
}

export interface DetectionInput {
  text: string;
  encoding: string;
  fileName: string;
  siblingNames: string[];
  mediaPresent: boolean;
}

export function detectFormat(input: DetectionInput, lines = input.text.split(/\r\n?|\n/)): DetectionResult {
  const scores = new Map<string, PatternScore>();
  for (const p of BOUNDARY_PATTERNS) {
    scores.set(p.id, { patternId: p.id, family: p.family, clock: p.clock, shape: p.shape, hits: 0 });
  }

  let scanned = 0;
  let firstHeaderLine = -1;
  const dateSamples: string[] = [];
  const timeSamples: string[] = [];
  let senderLessHeaders = 0;
  let attachedMarkers = 0;

  for (let i = 0; i < lines.length && scanned < SAMPLE_LIMIT; i += 1) {
    const line = lines[i];
    if (!line || !couldBeHeader(line)) continue;
    scanned += 1;
    const token = tokenizeLine(line);
    if (!token.matched) continue;
    if (firstHeaderLine < 0) firstHeaderLine = i;
    const score = scores.get(token.pattern.id)!;
    score.hits += 1;
    dateSamples.push(token.dateRaw);
    timeSamples.push(token.timeRaw);
    if (token.remainder.length > 0 && !token.remainder.includes(": ")) senderLessHeaders += 1;
    if (/<attached:/i.test(token.remainder)) attachedMarkers += 1;
  }

  const ranked = [...scores.values()].filter((s) => s.hits > 0).sort((a, b) => b.hits - a.hits);
  const top = ranked[0];
  const totalHits = ranked.reduce((sum, s) => sum + s.hits, 0);

  // Timestamp shape, locale, filename and viewing device cannot prove origin.
  const platform: Platform = "unknown";
  const platformConfidence: Confidence = "low";
  const platformEvidence = ["The text does not establish which app exported it. Choose an origin only if you know it."];
  if (top) platformEvidence.push(`${top.hits} of ${totalHits} sampled headers match the ${top.patternId} format (${top.shape}).`);

  // Clock format.
  const clock: ClockFormat = top ? top.clock : timeSamples.some((t) => /:/g.test(t)) ? "24h" : "unknown";

  // Date order from numeric evidence only.
  const { dateOrder, dateOrderConfidence, dateOrderEvidence, dateOrderAmbiguous } = detectDateOrder(dateSamples);

  const kindEvidence: string[] = [];
  const kind: ConversationKind = "unknown";
  if (senderLessHeaders > 0) {
    kindEvidence.push(`${senderLessHeaders.toLocaleString()} timestamped lines have no clear sender delimiter`);
  }
  if (attachedMarkers > 0) kindEvidence.push("Attachment references resolved through <attached:> markers");
  if (!input.mediaPresent) kindEvidence.push("No media files found next to the conversation text");

  return {
    platform,
    platformConfidence,
    platformEvidence,
    dateOrder,
    dateState: dateOrderAmbiguous ? "uncertain" : "automatic",
    originConfirmed: false,
    dateOrderConfidence,
    dateOrderEvidence,
    dateOrderAmbiguous,
    clock,
    encoding: input.encoding,
    mediaPresent: input.mediaPresent,
    kind,
    kindEvidence,
    boundaryPatternId: top?.patternId ?? "none",
    firstHeaderLine,
    sampleLineCount: scanned,
  };
}

export function detectDateOrder(samples: Iterable<string>) {
  let dayFirst = 0, monthFirst = 0, yearFirst = 0, unclear = 0;
  for (const sample of samples) {
    const options = dateOptions(sample);
    if (options.length > 1) { unclear++; continue; }
    switch (options[0]?.order) {
      case "YYYY/MM/DD": yearFirst++; break;
      case "DD/MM/YYYY": if (options[0].day !== options[0].month) dayFirst++; break;
      case "MM/DD/YYYY": monthFirst++; break;
    }
  }
  const conflict = dayFirst > 0 && monthFirst > 0;
  const dateOrder: DateOrder = conflict ? "unknown" : dayFirst ? "DD/MM/YYYY" : monthFirst ? "MM/DD/YYYY"
    : yearFirst && !unclear ? "YYYY/MM/DD" : "unknown";
  const dateOrderAmbiguous = conflict || (!!unclear && dateOrder === "unknown");
  const dateOrderConfidence: Confidence = dateOrder === "unknown" ? "low" : "high";
  const dateOrderEvidence = [
    `${dayFirst} day-first, ${monthFirst} month-first and ${yearFirst} year-first date values give direct evidence.`,
    ...(conflict ? ["The transcript mixes conventions. Check individual dates before choosing an order."]
      : dateOrderAmbiguous ? ["Day and month cannot be told apart from the available dates."] : []),
  ];
  return { dateOrder, dateOrderConfidence, dateOrderEvidence, dateOrderAmbiguous };
}

export function detectKind(
  participantCount: number,
  systemEventCount: number,
  groupPhraseHits: number,
): { kind: ConversationKind; evidence: string[] } {
  const evidence: string[] = [];
  if (groupPhraseHits > 0) {
    evidence.push(`${groupPhraseHits.toLocaleString()} system events name group membership or group settings changes`);
    return { kind: "group", evidence };
  }
  if (participantCount > 2) {
    evidence.push(`${participantCount} distinct senders appear in the export`);
    return { kind: "group", evidence };
  }
  if (participantCount === 2) {
    evidence.push("Exactly two distinct senders appear and no group events were found");
    return { kind: "direct", evidence };
  }
  if (participantCount === 1) {
    evidence.push("Only one sender appears; this may be a one-sided export or a notes-style chat");
    return { kind: "direct", evidence };
  }
  evidence.push(`No senders were identified (${systemEventCount} system events only)`);
  return { kind: "unknown", evidence };
}
