/** WhatsApp-only export recognition and parsing entry points. */

import { safeBasename } from "./archive";
import { parseConversationSteps, type ParseResult } from "./parser";
import { finish } from "./importWork";
import { couldBeHeader, tokenizeLine } from "./tokenizer";
import type { ArchiveEntry, DateOrder, Platform } from "./types";

export interface WhatsAppTextCandidate {
  entry: ArchiveEntry;
  score: number;
  reasons: string[];
}

export interface WhatsAppParseInput {
  text: string;
  entry: ArchiveEntry;
  siblingNames: string[];
  mediaPresent: boolean;
  encoding: string;
  platform: Platform | "auto";
  dateOrder: DateOrder | "auto";
  evidence: string[];
}

export function scoreWhatsAppTextEntry(entry: ArchiveEntry): WhatsAppTextCandidate {
  const reasons: string[] = [];
  let score = 0;
  const name = entry.name.toLowerCase();
  if (name.endsWith("_chat.txt")) { score += 40; reasons.push("name ends with _chat.txt (Android WhatsApp export convention)"); }
  if (/whatsapp chat with/.test(name)) { score += 40; reasons.push('name matches "WhatsApp Chat with …" (iOS WhatsApp export convention)'); }
  if (name === "message.txt") { score += 30; reasons.push("name is Message.txt (iOS WhatsApp export convention)"); }
  if (entry.extension === "txt") { score += 20; reasons.push(".txt extension"); }
  else if (entry.kind === "text") { score += 8; reasons.push("content looks like plain text"); }
  else score -= 50;
  const size = entry.uncompressedSize ?? entry.compressedSize;
  if (size > 512) { score += Math.min(20, Math.round(size / 65_536)); reasons.push("file is large enough to hold a conversation"); }
  if (size > 64 * 1024 * 1024) { score -= 10; reasons.push("very large text file"); }
  if (entry.depth > 0) { score += 5; reasons.push("found inside a nested archive"); }
  if (entry.flags.includes("path-traversal") || entry.flags.includes("not-extracted")) { score = -1000; reasons.push("entry was rejected by safety checks"); }
  return { entry, score, reasons };
}

export function recognizeWhatsAppHeaders(text: string): { hits: number; samples: number } {
  let hits = 0;
  let samples = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line || !couldBeHeader(line)) continue;
    samples += 1;
    if (tokenizeLine(line).matched) hits += 1;
    if (samples >= 50) break;
  }
  return { hits, samples };
}

export function isRecognizedWhatsAppFilename(name: string): boolean {
  const lower = name.toLocaleLowerCase();
  return lower.endsWith("_chat.txt") || /whatsapp chat with/.test(lower) || lower === "message.txt";
}

export function selectWhatsAppTextEntries(entries: ArchiveEntry[]): WhatsAppTextCandidate[] {
  return entries
    .map(scoreWhatsAppTextEntry)
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));
}

export function parseWhatsAppExport(input: WhatsAppParseInput): ParseResult {
  return finish(whatsAppSteps(input));
}

export function whatsAppSteps(input: WhatsAppParseInput) {
  return parseConversationSteps(input.text, {
    sourcePath: input.entry.path,
    sourceFileName: input.entry.name,
    containerName: input.entry.containerPath ? safeBasename(input.entry.containerPath) : undefined,
    siblingNames: input.siblingNames,
    mediaPresent: input.mediaPresent,
    encoding: input.encoding,
    platform: input.platform,
    dateOrder: input.dateOrder,
    detectionOverrideEvidence: input.evidence,
  });
}
