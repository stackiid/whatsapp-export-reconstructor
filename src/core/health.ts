import { archiveUsage } from "./associate";
/**
 * Archive Health Report.
 *
 * Built from inventory metadata and measured import counts only. It never
 * contains message bodies, attachment bytes or sender-authored text. It does
 * contain file names and conversation titles, which can reveal participant
 * names; the report says so in its `notes`.
 */

import type { ImportFailure, ImportResult, EntryFlag, ArchiveEntry } from "./types";

export type HealthStatus = "healthy" | "warnings" | "problems" | "failed";

export interface FileStatusRow {
  path: string;
  kind: ArchiveEntry["kind"];
  category?: string;
  mime?: string;
  sizeBytes?: number;
  signatureVerified: boolean;
  /** extractable: may be read on demand; blocked: refused by a safety rule; unreadable: could not be opened. */
  extraction: "extractable" | "blocked" | "unreadable";
  flags: EntryFlag[];
}

export interface ArchiveHealthReport {
  reportVersion: 1;
  generatedAt: string;
  generator: string;
  status: HealthStatus;
  statusReasons: string[];
  archive: {
    name: string;
    sizeBytes: number;
    sha256?: string;
    sha256Unavailable?: string;
    archiveId?: string;
  };
  inspection?: {
    inspectedAt: string;
    entryCount: number;
    nestedArchiveCount: number;
    maxNestingDepth: number;
    totalUncompressedBytes: number;
    parser: { id: string; version: string };
  };
  conversations: {
    sourceFile: string;
    title: string;
    kind: string;
    platform: string;
    platformConfidence: string;
    dateConvention: string;
    dateConventionConfidence: string;
    dateConventionAmbiguous: boolean;
    encoding: string;
    recordCount: number;
    systemEventCount: number;
    skippedLines: number;
  }[];
  media: {
    candidateFiles: number;
    byCategory: Record<string, number>;
    referencedMatched: number;
    referencedOmitted: number;
    linked: number;
    linkedByUser: number;
    pendingFiles: number;
    usedFiles: number;
    referencedMissing: number;
    referencedAmbiguous: number;
    referencedUnsupported: number;
    unreferenced: number;
  };
  duplicates: {
    probableDuplicateContentGroups: { sizeBytes: number; crc32: string; paths: string[] }[];
    duplicateNameCount: number;
    identityRule: string;
  };
  safety: {
    flags: EntryFlag[];
    violations: string[];
    limits: Record<string, number>;
    corruptionIndicators: string[];
  };
  files: FileStatusRow[];
  filesTruncated: number;
  diagnostics: string[];
  failure?: { code: string; title: string; message: string };
  notes: string[];
}

export const MAX_FILE_ROWS = 2000;
const GENERATOR = "WhatsApp Export Reconstructor (browser-only)";

const NOTES = [
  "Contains file names and conversation titles, which may include participant names. Contains no message bodies.",
  "Generated locally in the browser. Nothing was uploaded.",
  "A SHA-256 value identifies a byte sequence. It does not show who created the archive or that its content is authentic.",
  "Duplicate detection uses uncompressed size plus the CRC-32 recorded in the ZIP directory. CRC-32 is not collision resistant, so groups are labelled probable.",
];

const PROBLEM_FLAGS: EntryFlag[] = ["path-traversal", "oversized-entry", "suspicious-ratio", "not-extracted", "unreadable"];

function extractionOf(entry: ArchiveEntry): FileStatusRow["extraction"] {
  if (entry.flags.includes("unreadable")) return "unreadable";
  if (entry.flags.some((f) => f === "path-traversal" || f === "oversized-entry" || f === "suspicious-ratio" || f === "not-extracted")) return "blocked";
  return "extractable";
}

export function buildHealthReport(result: ImportResult, now: Date = new Date()): ArchiveHealthReport {
  const { inventory } = result;
  const problems: string[] = [];
  const warnings: string[] = [];

  for (const flag of inventory.flags) if (PROBLEM_FLAGS.includes(flag)) problems.push(`Safety flag raised: ${flag}`);
  const corruption = inventory.violations.filter((v) => /could not be opened|central directory/i.test(v));
  for (const c of corruption) problems.push(c);

  const usage = archiveUsage(inventory,result.conversations);
  let matched = 0, missing = 0, ambiguous = 0, unsupported = 0, omitted = 0, manual = 0;
  for (const doc of result.conversations) {
    matched += doc.importSummary.attachmentsMatched;
    omitted += doc.importSummary.attachmentsOmitted;
    manual += doc.importSummary.attachmentsManual;
    missing += doc.importSummary.attachmentsMissing;
    ambiguous += doc.importSummary.attachmentsAmbiguous;
    unsupported += doc.importSummary.attachmentsUnsupported;
    if (doc.detection.dateOrderAmbiguous) warnings.push(`${doc.title}: date convention is ambiguous`);
    if (doc.importSummary.unresolvedDates) warnings.push(`${doc.title}: ${doc.importSummary.unresolvedDates} unresolved timestamps`);
    if (doc.historyScope === "partial") warnings.push(`${doc.title}: owner identified a partial history`);
  }
  if (missing > 0) warnings.push(`${missing} referenced attachment(s) are missing from the archive`);
  if (ambiguous > 0) warnings.push(`${ambiguous} attachment reference(s) are ambiguous`);
  if (unsupported > 0) warnings.push(`${unsupported} linked attachment(s) have no preview`);
  if (result.unmatchedMedia.length > 0) warnings.push(`${result.unmatchedMedia.length} media file(s) are not referenced by any conversation`);
  if (inventory.flags.includes("signature-mismatch")) warnings.push("File signature disagrees with the extension for at least one entry");
  if (inventory.flags.includes("active-content")) warnings.push("Active content (HTML/script/SVG) is present; it is never rendered");
  if (inventory.duplicateContent.length > 0) warnings.push(`${inventory.duplicateContent.length} group(s) of probable duplicate files`);
  if (!result.integrity.sha256) warnings.push("SHA-256 could not be calculated");

  const byCategory: Record<string, number> = {};
  for (const e of inventory.mediaEntries) byCategory[e.category ?? "other"] = (byCategory[e.category ?? "other"] ?? 0) + 1;

  const files = inventory.entries.slice(0, MAX_FILE_ROWS).map<FileStatusRow>((e) => ({
    path: e.path,
    kind: e.kind,
    category: e.category,
    mime: e.mime,
    sizeBytes: e.uncompressedSize,
    signatureVerified: e.signatureVerified,
    extraction: extractionOf(e),
    flags: e.flags,
  }));

  const status: HealthStatus = problems.length > 0 ? "problems" : warnings.length > 0 ? "warnings" : "healthy";

  return {
    reportVersion: 1,
    generatedAt: now.toISOString(),
    generator: GENERATOR,
    status,
    statusReasons: [...problems, ...warnings],
    archive: {
      name: inventory.fileName,
      sizeBytes: inventory.fileSize,
      sha256: result.integrity.sha256,
      sha256Unavailable: result.integrity.unavailableReason,
      archiveId: result.archiveId,
    },
    inspection: {
      inspectedAt: now.toISOString(),
      entryCount: inventory.entries.length,
      nestedArchiveCount: inventory.nestedArchives.length,
      maxNestingDepth: inventory.maxDepthReached,
      totalUncompressedBytes: inventory.totalUncompressedBytes,
      parser: result.parser,
    },
    conversations: result.conversations.map((doc) => ({
      sourceFile: doc.importSummary.sourceFilePath,
      title: doc.title,
      kind: doc.kind,
      platform: doc.sourcePlatform,
      platformConfidence: doc.detection.platformConfidence,
      dateConvention: doc.detection.dateOrder,
      dateConventionConfidence: doc.detection.dateOrderConfidence,
      dateConventionAmbiguous: doc.detection.dateOrderAmbiguous,
      encoding: doc.importSummary.encoding,
      recordCount: doc.importSummary.messageCount,
      systemEventCount: doc.importSummary.systemEventCount,
      skippedLines: doc.importSummary.skippedLines,
    })),
    media: {
      candidateFiles: inventory.mediaEntries.length,
      byCategory,
      referencedMatched: matched,
      referencedOmitted: omitted, linked: matched+unsupported, linkedByUser: manual,
      pendingFiles: usage.candidates.length, usedFiles: usage.used,
      referencedMissing: missing,
      referencedAmbiguous: ambiguous,
      referencedUnsupported: unsupported,
      unreferenced: result.unmatchedMedia.length,
    },
    duplicates: {
      probableDuplicateContentGroups: inventory.duplicateContent.map((g) => ({ sizeBytes: g.size, crc32: g.crc32.toString(16).padStart(8, "0"), paths: g.paths })),
      duplicateNameCount: inventory.entries.filter((e) => e.flags.includes("duplicate-name")).length,
      identityRule: "same uncompressed size + same ZIP CRC-32 (probable, not cryptographic)",
    },
    safety: {
      flags: inventory.flags,
      violations: inventory.violations,
      limits: { ...inventory.limitsApplied },
      corruptionIndicators: corruption,
    },
    files,
    filesTruncated: Math.max(0, inventory.entries.length - MAX_FILE_ROWS),
    diagnostics: result.diagnostics,
    notes: NOTES,
  };
}

/** Report for an archive that could not be imported at all. */
export function buildFailureReport(
  file: { name: string; size: number },
  integrity: { sha256?: string; unavailableReason?: string },
  failure: ImportFailure,
  now: Date = new Date(),
): ArchiveHealthReport {
  return {
    reportVersion: 1,
    generatedAt: now.toISOString(),
    generator: GENERATOR,
    status: "failed",
    statusReasons: [`${failure.title}: ${failure.message}`],
    archive: { name: file.name, sizeBytes: file.size, sha256: integrity.sha256, sha256Unavailable: integrity.unavailableReason },
    conversations: [],
    media: { candidateFiles: 0, byCategory: {}, referencedMatched: 0, referencedOmitted: 0, linked: 0, linkedByUser: 0, pendingFiles: 0, usedFiles: 0, referencedMissing: 0, referencedAmbiguous: 0, referencedUnsupported: 0, unreferenced: 0 },
    duplicates: { probableDuplicateContentGroups: [], duplicateNameCount: 0, identityRule: "not evaluated" },
    safety: { flags: [], violations: [], limits: {}, corruptionIndicators: failure.code === "corrupt-archive" || failure.code === "not-a-zip" ? [failure.message] : [] },
    files: [],
    filesTruncated: 0,
    diagnostics: [],
    failure: { code: failure.code, title: failure.title, message: failure.message },
    notes: NOTES,
  };
}

export function healthReportToJson(report: ArchiveHealthReport): string {
  return JSON.stringify(report, null, 2);
}

export function healthReportToText(report: ArchiveHealthReport): string {
  const lines: string[] = [];
  lines.push("ARCHIVE HEALTH REPORT", `Generated: ${report.generatedAt}`, `Status: ${report.status.toUpperCase()}`, "");
  lines.push(`Archive: ${report.archive.name}`, `Size: ${report.archive.sizeBytes} bytes`);
  lines.push(`SHA-256: ${report.archive.sha256 ?? `unavailable (${report.archive.sha256Unavailable ?? "unknown reason"})`}`);
  if (report.inspection) {
    const i = report.inspection;
    lines.push(`Entries: ${i.entryCount}`, `Nested archives: ${i.nestedArchiveCount} (max depth ${i.maxNestingDepth})`, `Uncompressed total: ${i.totalUncompressedBytes} bytes`);
  }
  lines.push("");
  for (const c of report.conversations) {
    lines.push(`Conversation: ${c.title} [${c.sourceFile}]`, `  platform ${c.platform} (${c.platformConfidence}), date ${c.dateConvention} (${c.dateConventionConfidence}${c.dateConventionAmbiguous ? ", AMBIGUOUS" : ""}), encoding ${c.encoding}`, `  records ${c.recordCount}, system events ${c.systemEventCount}, skipped lines ${c.skippedLines}`);
  }
  const m = report.media;
  lines.push("", `Linked references: ${m.linked}, including ${m.linkedByUser} user links. Omitted: ${m.referencedOmitted}. Distinct files used: ${m.usedFiles}, pending: ${m.pendingFiles}.`);
  lines.push("", `Media files: ${m.candidateFiles}; matched ${m.referencedMatched}, missing ${m.referencedMissing}, ambiguous ${m.referencedAmbiguous}, unsupported ${m.referencedUnsupported}, unreferenced ${m.unreferenced}`);
  lines.push(`Probable duplicate groups: ${report.duplicates.probableDuplicateContentGroups.length}`);
  lines.push(`Safety flags: ${report.safety.flags.join(", ") || "none"}`);
  if (report.statusReasons.length) lines.push("", "Findings:", ...report.statusReasons.map((r) => `  - ${r}`));
  if (report.diagnostics.length) lines.push("", "Processing diagnostics:", ...report.diagnostics.map((d) => `  - ${d}`));
  lines.push("", "Notes:", ...report.notes.map((n) => `  - ${n}`));
  return lines.join("\n");
}

/** Download-safe file name: strips path separators, control characters and extensions. */
export function healthReportFileName(archiveName: string, ext: "json" | "txt"): string {
  const base = archiveName.replace(/\.[a-z0-9]+$/i, "").replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^[._-]+/, "").slice(0, 60);
  return `${base || "archive"}-health-report.${ext}`;
}
