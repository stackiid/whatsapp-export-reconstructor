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

export function detectFormat(input: DetectionInput): DetectionResult {
  const lines = input.text.split(/\r?\n/);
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
  let mediaOmittedMarkers = 0;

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
    if (/\b(?:media|image|video|audio|sticker|gif|document)\s+omitted\b/i.test(token.remainder)) mediaOmittedMarkers += 1;
  }

  const ranked = [...scores.values()].filter((s) => s.hits > 0).sort((a, b) => b.hits - a.hits);
  const top = ranked[0];
  const totalHits = ranked.reduce((sum, s) => sum + s.hits, 0);

  // Platform: pattern family first, filename and marker conventions as support.
  const platformEvidence: string[] = [];
  let platform: Platform = "unknown";
  let platformConfidence: Confidence = "low";

  if (top) {
    const familyHits = ranked.filter((s) => s.family === top.family).reduce((sum, s) => sum + s.hits, 0);
    platformEvidence.push(
      `${familyHits.toLocaleString()} of ${totalHits.toLocaleString()} sampled headers matched the ${top.shape} shape`,
    );
    if (top.clock === "12h") {
      platformEvidence.push("Timestamps use a 12-hour clock with AM/PM, the convention in iOS exports");
    } else if (top.patternId === "bracketed-24h-seconds") {
      platformEvidence.push("Bracketed timestamps include seconds, the convention in Android exports");
    }
  }

  const nameEvidence = input.fileName.toLowerCase();
  const iosNameHints =
    /whatsapp chat( with)?/.test(nameEvidence) ||
    nameEvidence === "message.txt" ||
    input.siblingNames.some((n) => /whatsapp chat with/i.test(n));
  const androidNameHints = /(^|\/)_chat\.txt$/i.test(input.fileName) || /_chat\.txt$/i.test(input.fileName);

  if (iosNameHints) platformEvidence.push(`File naming matches the iOS convention (single "WhatsApp Chat with …" / "Message" text file)`);
  if (androidNameHints) platformEvidence.push(`File naming matches the Android convention ("…_chat.txt")`);
  if (attachedMarkers > 0) platformEvidence.push(`${attachedMarkers.toLocaleString()} "<attached: filename>" markers found (iOS convention)`);
  if (mediaOmittedMarkers > 0 && attachedMarkers === 0) {
    platformEvidence.push(`${mediaOmittedMarkers.toLocaleString()} "… omitted" markers found without "<attached:>" markers (Android convention)`);
  }

  const familyScore = (family: "android" | "ios") => ranked.filter((s) => s.family === family).reduce((sum, s) => sum + s.hits, 0);
  const androidHits = familyScore("android");
  const iosHits = familyScore("ios");

  if (iosHits > androidHits && iosHits > 0) {
    platform = "ios";
    platformConfidence = iosHits > 20 && androidHits === 0 ? "high" : "medium";
  } else if (androidHits > iosHits && androidHits > 0) {
    platform = "android";
    platformConfidence = androidHits > 20 && iosHits === 0 ? "high" : "medium";
  } else if (attachedMarkers > 0) {
    platform = "ios";
    platformConfidence = "low";
  } else if (iosNameHints) {
    platform = "ios";
    platformConfidence = "low";
  } else if (androidNameHints) {
    platform = "android";
    platformConfidence = "low";
  }

  if (platform === "unknown") {
    platformEvidence.push("No header shape matched with enough support to name a platform");
  }
  if (platformConfidence !== "high" && platform !== "unknown") {
    platformEvidence.push("Confidence is not high: review the platform setting before trusting timestamps");
  }

  // Clock format.
  const clock: ClockFormat = top ? top.clock : timeSamples.some((t) => /:/g.test(t)) ? "24h" : "unknown";

  // Date order from numeric evidence only.
  const { dateOrder, dateOrderConfidence, dateOrderEvidence, dateOrderAmbiguous } = detectDateOrder(dateSamples, platform, clock);

  const kindEvidence: string[] = [];
  const kind: ConversationKind = "unknown";
  if (senderLessHeaders > 0) {
    kindEvidence.push(`${senderLessHeaders.toLocaleString()} timestamped lines carry no "sender:" delimiter (system events)`);
  }
  if (attachedMarkers > 0) kindEvidence.push("Attachment references resolved through <attached:> markers");
  if (!input.mediaPresent) kindEvidence.push("No media files found next to the conversation text");

  return {
    platform,
    platformConfidence,
    platformEvidence,
    dateOrder,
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

function detectDateOrder(
  samples: string[],
  platform: Platform,
  clock: ClockFormat,
): {
  dateOrder: DateOrder;
  dateOrderConfidence: Confidence;
  dateOrderEvidence: string[];
  dateOrderAmbiguous: boolean;
} {
  const evidence: string[] = [];
  const limited = samples.slice(0, 800);
  let firstGt12 = 0;
  let secondGt12 = 0;
  let fourDigitFirst = 0;
  let twoDigitYear = 0;

  for (const sample of limited) {
    const parts = sample.split(/[/.-]/).map((p) => p.trim());
    if (parts.length < 3) continue;
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    const c = Number(parts[2]);
    if (parts[0].length === 4) fourDigitFirst += 1;
    if (parts[2].length === 2) twoDigitYear += 1;
    if (Number.isFinite(a) && a > 12) firstGt12 += 1;
    if (Number.isFinite(b) && b > 12) secondGt12 += 1;
    if (!Number.isFinite(c)) continue;
  }

  if (fourDigitFirst > limited.length * 0.6 && fourDigitFirst > 0) {
    evidence.push(`${fourDigitFirst.toLocaleString()} dates lead with a 4-digit year`);
    return {
      dateOrder: "YYYY/MM/DD",
      dateOrderConfidence: "high",
      dateOrderEvidence: evidence,
      dateOrderAmbiguous: false,
    };
  }
  if (firstGt12 > 0 && secondGt12 === 0) {
    evidence.push(`${firstGt12.toLocaleString()} dates have a first component above 12, so the day comes first`);
    return { dateOrder: "DD/MM/YYYY", dateOrderConfidence: "high", dateOrderEvidence: evidence, dateOrderAmbiguous: false };
  }
  if (secondGt12 > 0 && firstGt12 === 0) {
    evidence.push(`${secondGt12.toLocaleString()} dates have a second component above 12, so the month comes first`);
    return { dateOrder: "MM/DD/YYYY", dateOrderConfidence: "high", dateOrderEvidence: evidence, dateOrderAmbiguous: false };
  }
  if (firstGt12 > 0 && secondGt12 > 0) {
    evidence.push(
      `Both components exceed 12 in different records (${firstGt12.toLocaleString()} day-first, ${secondGt12.toLocaleString()} month-first). This export mixes conventions or contains malformed dates.`,
    );
    return {
      dateOrder: firstGt12 >= secondGt12 ? "DD/MM/YYYY" : "MM/DD/YYYY",
      dateOrderConfidence: "low",
      dateOrderEvidence: evidence,
      dateOrderAmbiguous: true,
    };
  }

  evidence.push("No sampled date has a component above 12, so day and month cannot be told apart from the data");
  if (clock === "12h") evidence.push("12-hour clock suggests a locale that usually writes month first, but this is not proof");
  if (platform === "ios") evidence.push("iOS exports follow the device locale; the phone's region setting decides the order");
  if (twoDigitYear > 0) evidence.push(`${twoDigitYear.toLocaleString()} dates use a 2-digit year`);

  return {
    dateOrder: platform === "ios" || clock === "12h" ? "MM/DD/YYYY" : "DD/MM/YYYY",
    dateOrderConfidence: "low",
    dateOrderEvidence: evidence,
    dateOrderAmbiguous: true,
  };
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
