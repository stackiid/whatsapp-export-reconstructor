import { linkLabel } from "../associate";
/**
 * Documentation bundle ("exported archive record").
 *
 * Produces a ZIP with a numbered transcript (TXT, JSON, CSV), a human-readable
 * processing record and a machine-readable processing manifest that carries the
 * source archive's SHA-256 and the SHA-256 of every other file in the bundle.
 *
 * Wording is deliberately neutral. A hash identifies exact bytes. It does not show
 * who created the archive, that the conversation is genuine, or that anything was
 * unaltered before export. Nothing here makes a statement about legal admissibility.
 */

import JSZip from "jszip";
import { digest, reviewMedia } from "../export/review";
import { toCsv } from "../export/csv";
import { buildExportSummary, describeSelection, EXPORT_SUMMARY_DISCLAIMER } from "../export/serialize";
import { exportHeader, exportTitle, mediaAllowed, type ExportOptions } from "../export/options";
import { safeDownloadName } from "../export/filenames";
import { registry } from "../resources";
import { scanForLeaks, type LeakFinding, type ProtectedStrings, type RedactionSummary } from "../redaction";
import { SCHEMA_VERSION, type ArchiveEntry, type ChatDocument, type ChatMessage } from "../types";

export const DOCUMENTATION_FORMAT_VERSION = 1;
export const APPLICATION_NAME = "WhatsApp Export Reconstructor (browser-only)";

/** Exact sentences that state limits. Tests exempt these from the forbidden-claims check. */
export const DOCUMENTATION_NOTES: readonly string[] = [
  "A file integrity hash identifies the exact bytes of a file. It does not show who created the archive, or that its content is complete, genuine or unaltered before it was exported.",
  "This record describes how the files in this bundle were produced from the supplied archive by this application. It states nothing about whether the conversation is accurate.",
  "This record is not a statement about whether the material is acceptable for any legal, regulatory or institutional purpose.",
  "The processing manifest lists the hash of every other file in the bundle. A file cannot contain its own hash, so the manifest's own hash is shown in the application after export and is not stored in the bundle.",
];

export interface Provenance {
  archiveName: string;
  archiveSha256?: string;
  archiveSha256Unavailable?: string;
  importedAt?: string;
  sourceFilePath: string;
  parser: { id: string; version: string };
  importDiagnostics: string[];
}

export interface TransformationStep {
  step: string;
  at: string;
  detail: string;
}

export interface DocumentationInput {
  doc: ChatDocument;
  messages: ChatMessage[];
  options: ExportOptions;
  provenance: Provenance;
  entriesById: Map<string, ArchiveEntry>;
  redaction?: { summary: RedactionSummary; rules: string[] };
  protectedStrings?: ProtectedStrings;
  now?: Date;
  shouldCancel?: () => boolean;
  onProgress?: (done: number, total: number, label: string) => void;
}

export interface FileHash {
  path: string;
  sizeBytes: number;
  sha256: string | null;
  sha256Unavailable?: string;
}

export interface DocumentationResult {
  blob: Blob;
  fileName: string;
  files: FileHash[];
  manifestSha256: string | null;
  manifestSha256Unavailable?: string;
  mediaIncluded: number;
  mediaSkipped: string[];
  leaks: LeakFinding[];
}

const pad = (n: number, w = 4) => String(n).padStart(w, "0");

function describeAttachment(a: ChatMessage["attachments"][number]): string {
  return `${a.filename || "(no file name)"} [${a.category}, ${a.status}${linkLabel(a) ? `, ${linkLabel(a)}` : ""}${a.redacted ? ", removed by redaction" : ""}]`;
}

function parsedLabel(m: ChatMessage): string {
  if (!m.timestampIso) return "not available";
  return `${m.timestampIso.replace("T", " ")} (wall clock as written, no timezone; precision ${m.timestampPrecision})`;
}

export function buildTranscriptText(doc: ChatDocument, messages: ChatMessage[], options: ExportOptions): string {
  const lines: string[] = [];
  lines.push(`Reconstructed transcript: ${exportTitle(doc, options)}`);
  lines.push("Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.");
  const header = exportHeader(options);
  if (header) for (const h of header.split("\n").filter(Boolean)) lines.push(h);
  lines.push(
    `Records in this file: ${messages.length}`,
    "Each record includes the timestamp as written, the parsed value when available and the selected transcript text.",
    "",
  );
  messages.forEach((m, i) => {
    lines.push(`Record ${pad(i + 1)} of ${pad(messages.length)}`);
    lines.push(`  Source record number: ${m.sequence + 1}`);
    lines.push(`  Timestamp as written: ${m.rawTimestamp || "(none)"}`);
    lines.push(`  Timestamp parsed: ${parsedLabel(m)}`);
    lines.push(
      `  Participant: ${m.senderName ?? (m.systemActor ? `${m.systemActor} (named in a system event)` : "(none stated)")}`,
    );
    lines.push(`  Record type: ${m.type}${m.isSystemEvent ? " (system event)" : ""}`);
    lines.push(
      `  Source data reference: ${doc.importSummary.sourceFilePath}, lines ${m.sourceLineStart}-${m.sourceLineEnd}`,
    );
    lines.push(
      `  Attachment references: ${m.attachments.length === 0 ? "none" : m.attachments.map(describeAttachment).join("; ")}`,
    );
    if (m.diagnostics.length > 0) lines.push(`  Processing notes: ${m.diagnostics.join(" | ")}`);
    lines.push("  Text:");
    for (const t of (m.body || "(empty)").split("\n")) lines.push(`    ${t}`);
    lines.push("");
  });
  return lines.join("\n");
}

export function buildTranscriptJson(
  doc: ChatDocument,
  messages: ChatMessage[],
  options: ExportOptions,
  provenance: Provenance,
): string {
  return JSON.stringify(
    {
      documentationFormatVersion: DOCUMENTATION_FORMAT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      historyScope: doc.historyScope,
      title: exportTitle(doc, options),
      header: exportHeader(options) || null,
      sourceArchive: {
        name: provenance.archiveName,
        sha256: provenance.archiveSha256 ?? null,
        sha256Unavailable: provenance.archiveSha256Unavailable ?? null,
      },
      sourceDataReference: doc.importSummary.sourceFilePath,
      recordCount: messages.length,
      records: messages.map((m, i) => ({
        exportNumber: i + 1,
        sourceRecordNumber: m.sequence + 1,
        timestampAsWritten: m.rawTimestamp,
        dateState: m.dateState,
        marker: m.marker ?? null,
        timestampParsedWallClock: m.timestampIso ?? null,
        timestampPrecision: m.timestampPrecision,
        participant: m.senderName ?? null,
        systemActor: m.systemActor ?? null,
        recordType: m.type,
        isSystemEvent: m.isSystemEvent,
        sourceLines: { start: m.sourceLineStart, end: m.sourceLineEnd },
        text: m.body,
        attachments: m.attachments.map((a) => ({
          fileName: a.filename,
          linked: Boolean(a.entryId),
          linkedFileName: a.linkedFilename,
          linkMethod: a.linkMethod,
          preview: a.preview,
          category: a.category,
          status: a.status,
          statusReason: a.statusReason,
          candidateEntryIds: a.candidateEntryIds ?? [],
          removedByRedaction: a.redacted === true,
        })),
        processingNotes: m.diagnostics,
      })),
    },
    null,
    2,
  );
}

function buildHistory(input: DocumentationInput, now: Date): TransformationStep[] {
  const { provenance, doc, messages, options, redaction } = input;
  const at = now.toISOString();
  const steps: TransformationStep[] = [
    {
      step: "Archive read",
      at: provenance.importedAt ?? at,
      detail: `Archive "${provenance.archiveName}" read locally. ${provenance.archiveSha256 ? `SHA-256 ${provenance.archiveSha256}.` : `SHA-256 not calculated: ${provenance.archiveSha256Unavailable ?? "reason not recorded"}.`}`,
    },
    {
      step: "Parsed",
      at: provenance.importedAt ?? at,
      detail: `Parsed with WhatsApp parser ${provenance.parser.id} ${provenance.parser.version}: ${doc.importSummary.messageCount} records, platform ${doc.sourcePlatform}, date order ${doc.detection.dateOrder}, ${doc.importSummary.skippedLines} skipped line(s).`,
    },
    {
      step: "Selected",
      at,
      detail: `${describeSelection(doc, options)}; ${messages.length} of ${doc.importSummary.messageCount} records.`,
    },
  ];
  if (redaction) {
    const r = redaction.summary;
    steps.push({
      step: "Redacted",
      at,
      detail: `Applied by the user: ${redaction.rules.join("; ") || "no rules"}. ${r.nameReplacements} name replacement(s), ${r.phoneReplacements} phone number(s), ${r.emailReplacements} email address(es), ${r.bodiesRemoved} text removal(s), ${r.attachmentsRemoved} attachment removal(s). Internal ids were replaced by sequence numbers. Original media and surrounding context can still identify people.`,
    });
  } else {
    steps.push({ step: "Redaction", at, detail: "None applied." });
  }
  steps.push({ step: "Exported", at, detail: "Documentation bundle written locally in the browser." });
  return steps;
}

function buildProcessingRecord(
  input: DocumentationInput,
  history: TransformationStep[],
  files: FileHash[],
  now: Date,
): string {
  const { doc, messages, options, provenance, redaction } = input;
  const out: string[] = [];
  out.push("EXPORTED ARCHIVE RECORD: PROCESSING MANIFEST", "");
  out.push(`Processing timestamp (UTC): ${now.toISOString()}`);
  out.push(`Application: ${APPLICATION_NAME}`);
  out.push(`Documentation format version: ${DOCUMENTATION_FORMAT_VERSION}`);
  out.push(`Schema version: ${SCHEMA_VERSION}`);
  out.push(`Parser: WhatsApp parser ${provenance.parser.id} ${provenance.parser.version}`, "");
  out.push("Source archive");
  out.push(`  Name: ${provenance.archiveName}`);
  out.push(
    `  File integrity hash (SHA-256): ${provenance.archiveSha256 ?? `not calculated (${provenance.archiveSha256Unavailable ?? "reason not recorded"})`}`,
  );
  out.push(`  Source data reference: ${provenance.sourceFilePath}`, "");
  out.push("Selection");
  // The bundle states its limits once, in the Notes section below.
  for (const line of buildExportSummary(doc, messages, options, now))
    if (line !== EXPORT_SUMMARY_DISCLAIMER) out.push(`  ${line}`);
  out.push("");
  if (redaction) {
    out.push("Redaction (chosen by the user)");
    for (const r of redaction.rules) out.push(`  - ${r}`);
    out.push("  Counts only are recorded here. Removed values are not stored in this bundle.", "");
  }
  out.push("Transformation history");
  history.forEach((h, i) => out.push(`  ${i + 1}. ${h.step} (${h.at}): ${h.detail}`));
  out.push("");
  const diag = provenance.importDiagnostics;
  out.push(`Import diagnostics (${diag.length})`);
  for (const d of diag.slice(0, 200)) out.push(`  - ${d}`);
  if (diag.length > 200) out.push(`  ... ${diag.length - 200} more not listed`);
  out.push("", "File integrity hashes (SHA-256)");
  for (const f of files)
    out.push(
      `  ${f.sha256 ?? `not calculated (${f.sha256Unavailable ?? "unknown reason"})`}  ${f.sizeBytes} bytes  ${f.path}`,
    );
  out.push("", "Notes");
  for (const n of DOCUMENTATION_NOTES) out.push(`  - ${n}`);
  return out.join("\n");
}

async function hashText(path: string, text: string): Promise<FileHash> {
  const blob = new Blob([text], { type: "text/plain" });
  const h = { sha256: await digest(blob), unavailableReason: undefined };
  return { path, sizeBytes: blob.size, sha256: h.sha256 ?? null, sha256Unavailable: h.unavailableReason };
}

export async function buildDocumentationBundle(input: DocumentationInput): Promise<DocumentationResult> {
  const { doc, messages, options, entriesById } = input;
  const now = input.now ?? new Date();
  const zip = new JSZip();
  const cancel = () => {
    if (input.shouldCancel?.()) throw new Error("Export cancelled");
  };

  cancel();
  const transcriptTxt = buildTranscriptText(doc, messages, options);
  const transcriptJson = buildTranscriptJson(doc, messages, options, input.provenance);
  const transcriptCsv = toCsv(doc, messages, { mediaCategories: options.mediaCategories });
  const textFiles: [string, string][] = [
    ["transcript.txt", transcriptTxt],
    ["transcript.json", transcriptJson],
    ["transcript.csv", transcriptCsv],
  ];
  for (const [name, text] of textFiles) zip.file(name, text, { compression: "DEFLATE" });

  const hashes: FileHash[] = [];
  for (const [name, text] of textFiles) hashes.push(await hashText(name, text));

  const paths = new Map<string, string>();
  const mediaSkipped: string[] = [];
  const mediaFiles: { path: string; sizeBytes: number; sha256: string | null }[] = [];
  let mediaIncluded = 0;
  if (options.includeMedia) {
    const wanted = new Map<string, ArchiveEntry>();
    for (const m of messages) {
      for (const a of m.attachments) {
        if (!a.entryId || a.redacted || !mediaAllowed(a, options)) continue;
        const entry = entriesById.get(a.entryId);
        if (entry) wanted.set(entry.id, entry);
      }
    }
    let done = 0;
    for (const entry of wanted.values()) {
      cancel();
      done += 1;
      const anonymous = options.anonymizeMediaNames === true;
      input.onProgress?.(done, wanted.size, anonymous ? `Copying attachment ${done}` : `Copying ${entry.name}`);
      const blob = await registry.getBlob(entry);
      if (!blob) {
        mediaSkipped.push(
          anonymous ? `attachment ${done} (could not be extracted)` : `${entry.name} (could not be extracted)`,
        );
        continue;
      }
      const ext = entry.extension ? `.${entry.extension.replace(/[^a-z0-9]/gi, "").slice(0, 8)}` : "";
      const base = anonymous ? `attachment-${pad(done)}${ext}` : safeDownloadName(entry.name, `attachment-${pad(done)}`);
      let path = `media/${base}`;
      let suffix = done;
      while (zip.file(path)) path = "media/" + pad(suffix++) + "-" + base;
      paths.set(entry.id, path);
      zip.file(path, new Uint8Array(await blob.arrayBuffer()));
      const h = { sha256: await digest(blob), unavailableReason: undefined };
      mediaFiles.push({ path, sizeBytes: blob.size, sha256: h.sha256 ?? null });
      hashes.push({ path, sizeBytes: blob.size, sha256: h.sha256 ?? null, sha256Unavailable: h.unavailableReason });
      mediaIncluded += 1;
    }
  }

  const history = buildHistory(input, now);
  const record = buildProcessingRecord(input, history, hashes, now);
  zip.file("processing-record.txt", record, { compression: "DEFLATE" });
  const recordHash = await hashText("processing-record.txt", record);
  // The record lists the other files' hashes; its own hash is in the manifest, which cannot list itself.
  const mediaReview = reviewMedia(messages, options, entriesById, "documentation");
  const manifest = {
    manifestVersion: DOCUMENTATION_FORMAT_VERSION,
    processedAt: now.toISOString(),
    application: APPLICATION_NAME,
    schemaVersion: SCHEMA_VERSION,
    parser: input.provenance.parser,
    sourceArchive: {
      name: input.provenance.archiveName,
      sha256: input.provenance.archiveSha256 ?? null,
      sha256Unavailable: input.provenance.archiveSha256Unavailable ?? null,
      importedAt: input.provenance.importedAt ?? null,
      sourceDataReference: input.provenance.sourceFilePath,
    },
    selection: {
      description: describeSelection(doc, options),
      recordsExported: messages.length,
      recordsInConversation: doc.importSummary.messageCount,
    },
    redaction: input.redaction
      ? { applied: true, rules: input.redaction.rules, counts: input.redaction.summary }
      : { applied: false },
    transformationHistory: history,
    importDiagnostics: input.provenance.importDiagnostics.slice(0, 500),
    files: [...hashes, recordHash],
    references: messages.flatMap((m) =>
      m.attachments.map((a, i) => ({
        record: m.sequence + 1,
        attachment: i + 1,
        path: paths.get(a.entryId ?? "") ?? null,
      })),
    ),
    omitted: mediaReview.omitted,
    omittedCount: mediaReview.omitted.length + mediaSkipped.length,
    media: mediaFiles,
    mediaSkipped,
    notes: DOCUMENTATION_NOTES,
  };
  const manifestText = JSON.stringify(manifest, null, 2);
  zip.file("processing-manifest.json", manifestText, { compression: "DEFLATE" });
  const manifestHash = await hashText("processing-manifest.json", manifestText);

  let leaks: LeakFinding[] = [];
  if (input.protectedStrings) {
    const texts = [
      ...textFiles.map(([name, text]) => ({ name, text })),
      { name: "processing-record.txt", text: record },
      { name: "processing-manifest.json", text: manifestText },
    ];
    const names = [...texts, ...mediaFiles.map((f) => ({ name: f.path, text: "" }))];
    leaks = scanForLeaks(names, input.protectedStrings);
  }

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  cancel();
  const fileName = `documentation-bundle-${now.toISOString().slice(0, 10)}.zip`;
  return {
    blob,
    fileName,
    files: [...hashes, recordHash, manifestHash],
    manifestSha256: manifestHash.sha256,
    manifestSha256Unavailable: manifestHash.sha256Unavailable,
    mediaIncluded,
    mediaSkipped,
    leaks,
  };
}
