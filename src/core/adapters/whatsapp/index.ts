import { parseConversation } from "../../parser";
import { couldBeHeader, tokenizeLine } from "../../tokenizer";
import type { ArchiveEntry } from "../../types";
import { safeBasename } from "../../archive";
import type { AdapterParseInput, PlatformAdapter, TextCandidate } from "../contracts";

function scoreTextEntry(entry: ArchiveEntry): TextCandidate {
  const reasons: string[] = [];
  let score = 0;
  const name = entry.name.toLowerCase();
  if (name.endsWith("_chat.txt")) { score += 40; reasons.push("name ends with _chat.txt (Android export convention)"); }
  if (/whatsapp chat with/.test(name)) { score += 40; reasons.push('name matches "WhatsApp Chat with …" (iOS export convention)'); }
  if (name === "message.txt") { score += 30; reasons.push("name is Message.txt (iOS export convention)"); }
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

function sampleRecognition(text: string): { hits: number; samples: number } {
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

function parse(input: AdapterParseInput) {
  return parseConversation(input.text, {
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

export const whatsappAdapter: PlatformAdapter = {
  id: "whatsapp",
  label: "WhatsApp",
  version: "1.0.0",
  status: "verified",
  review: {
    sampleFormatDocumentation: { ref: "docs/adapters/whatsapp.md", summary: "Observed Android and iOS export layouts, file naming and media conventions." },
    legalAndTermsReview: { ref: "docs/adapters/whatsapp.md", summary: "Design review recorded in docs/adapters/whatsapp.md: user-supplied export files only; no account access, scraping or login automation. The maintainer must confirm the terms-of-use review before release.", reviewedBy: "Pending maintainer sign-off", reviewedOn: "pending" },
    deterministicDetection: { ref: "tests/unit/phase3-adapters.test.ts", summary: "Candidate scoring and selection are independent of entry order." },
    parserSpecification: { ref: "docs/parser-specification.md", summary: "Boundary patterns, sender split rules, system-event rules, timestamp resolution." },
    normalizationMapping: { ref: "docs/adapters/whatsapp.md", summary: "Mapping from parsed records to the ChatDocument schema v1." },
    unsupportedFieldBehavior: { ref: "docs/adapters/whatsapp.md", summary: "Unmatched lines are kept with a diagnostic; unknown media types are listed as unsupported." },
    privacyReview: { ref: "docs/adapters/whatsapp.md", summary: "Processed locally; diagnostics may quote source text and are scrubbed by redaction." },
    securityReview: { ref: "tests/unit/security.test.ts", summary: "Hostile bodies, filenames and archive structures covered by regression tests." },
    unitFixtures: { ref: "tests/fixtures/samples.ts", summary: "Android group, iOS direct, dash-format, hostile and media fixtures." },
    regressionTests: { ref: "tests/unit/core.test.ts", summary: "Parser, detection, timestamp, attachment and archive regression suite." },
    compatibilityReport: { ref: "docs/compatibility.md", summary: "Tested and untested export variants recorded with their status." },
  },
  scoreTextEntry,
  sampleRecognition,
  parse,
};
