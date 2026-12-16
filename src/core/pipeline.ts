/**
 * Import pipeline: the only place that orchestrates stages end to end.
 *
 * Progress is always measured (entries processed, files parsed). Where nothing
 * can be measured the stage reports `progress: null` and the UI shows an
 * indeterminate indicator. No artificial delays, no invented percentages.
 *
 * Parsing and matching use short cooperative slices on the main thread.
 */

import { ArchiveError, inspectArchive, readEntry, stableId, truncateMiddle } from "./archive";
import { isRecognizedWhatsAppFilename, whatsAppSteps, recognizeWhatsAppHeaders, selectWhatsAppTextEntries } from "./whatsapp";
import { inspectTranscript, readSource, validateSource, type SourceRead } from "./source";
import { runSteps } from "./importWork";
import { decodeTextBytes } from "./decoding";
import { associateMediaSteps } from "./associate";
import { buildChatDocument } from "./parser";
import { registry } from "./resources";
import {
  DEFAULT_LIMITS,
  type ArchiveEntry,
  type ArchiveIntegrity,
  type ChatDocument,
  type DateOrder,
  type DetectionResult,
  type ImportFailure,
  type ImportResult,
  type ImportTimings,
  type Platform,
  type ResourceLimits,
  type StageId,
  type StageState,
} from "./types";

export const STAGE_LABELS: Record<StageId, string> = {
  reading: "Reading file",
  inspecting: "Inspecting files",
  detecting: "Detecting export format",
  "locating-text": "Finding conversation text",
  "identifying-media": "Identifying media",
  parsing: "Parsing messages",
  matching: "Matching attachments",
  preparing: "Preparing conversation",
};

export const STAGE_ORDER: StageId[] = [
  "reading",
  "inspecting",
  "identifying-media",
  "locating-text",
  "detecting",
  "parsing",
  "matching",
  "preparing",
];

export interface PerSourceOverride {
  platform?: Platform | "auto";
  dateOrder?: DateOrder | "auto";
}

export interface ImportContext {
  file: File;
  companions?: File[];
  prepared?: SourceRead;
  signal?: AbortSignal;
  /** Defer publishing resources until indexing and all other work succeed. */
  stageResources?: (commit: () => void) => void;
  /** Scopes ids when several archives share a session. Derived from the file hash when omitted. */
  archiveId?: string;
  /** Precomputed SHA-256 (hex). Computed here when omitted. */
  sha256?: string;
  limits?: ResourceLimits;
  overrides?: Record<string, PerSourceOverride>;
  onStage: (stage: StageState) => void;
  shouldCancel?: () => boolean;
}

/** Deterministic archive id: derived from the content hash when available. */
export function archiveIdFor(file: { name: string; size: number }, sha256?: string): string {
  return sha256 ? `a-${sha256}` : `a-${stableId(`${file.name}:${file.size}:${"lastModified" in file ? file.lastModified : 0}`)}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

export const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });

function emit(onStage: ImportContext["onStage"], id: StageId, status: StageState["status"], progress: number | null, detail?: string) {
  onStage({ id, label: STAGE_LABELS[id], status, progress, detail });
}

export class ImportCancelled extends Error {}

export function toFailure(err: unknown): ImportFailure {
  if (err instanceof ArchiveError) {
    const code = err.code as ImportFailure["code"];
    return { code, title: titleFor(code), message: err.message, hint: hintFor(code) };
  }
  if (err instanceof ImportCancelled) {
    return { code: "cancelled", title: "Import cancelled", message: "This file was stopped. Previously opened chats are unchanged.", hint: "Import again whenever you are ready." };
  }
  if (err instanceof DOMException && /quota|memory/i.test(err.message)) {
    return {
      code: "memory",
      title: "The browser ran out of memory",
      message: err.message,
      hint: "Import a smaller export, close other tabs, or lower the extraction limits in Settings.",
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { code: "unknown", title: "Import failed", message, hint: "Try again; if it keeps failing, check the archive opens in your file manager." };
}

function titleFor(code: ImportFailure["code"]): string {
  switch (code) {
    case "not-a-zip": return "That file is not a ZIP archive";
    case "corrupt-archive": return "The archive could not be opened";
    case "too-large": return "File exceeds the size limit";
    case "too-many-entries": return "Archive has too many entries";
    case "decompression-limit": return "Decompression limit reached";
    case "no-conversation-text": return "No conversation text found";
    case "empty-conversation": return "The conversation file is empty";
    case "unsupported-encoding": return "Unsupported text encoding";
    case "cancelled": return "Import cancelled";
    case "memory": return "Out of memory";
    default: return "Import failed";
  }
}

function hintFor(code: ImportFailure["code"]): string | undefined {
  switch (code) {
    case "no-conversation-text":
      return "In WhatsApp, open a chat and choose Export chat. Select its ZIP or the original TXT with message dates and times. Encrypted backups cannot be read.";
    case "too-large":
      return "Try a smaller export or export without media.";
    case "decompression-limit":
      return "Raise the extraction limits in Settings if you trust this archive.";
    default:
      return undefined;
  }
}

export async function runImport(ctx: ImportContext): Promise<ImportResult> {
  const limits = { ...DEFAULT_LIMITS, ...ctx.limits };
  const timings: ImportTimings = { totalMs: 0, readMs: 0, inspectMs: 0, parseMs: 0, associateMs: 0 };
  const startedAt = Date.now();
  const diagnostics: string[] = [];

  const cancel = () => {
    if (ctx.signal?.aborted || ctx.shouldCancel?.()) throw new ImportCancelled("cancelled");
  };

  emit(ctx.onStage, "reading", "active", null, `${ctx.file.name} (${Math.round(ctx.file.size / 1024).toLocaleString()} KB)`);
  const readStart = Date.now();
  cancel();
  const companions = ctx.companions ?? [];
  validateSource(ctx.file, companions, limits);
  const input = ctx.prepared ?? await readSource(ctx.file, companions, limits, cancel, (done) => {
    emit(ctx.onStage, "reading", "active", done / ctx.file.size, `${done.toLocaleString()} bytes read`);
  }, ctx.sha256 ? { sha256: ctx.sha256 } : undefined);
  const integrity: ArchiveIntegrity = input.integrity;
  if (!integrity.sha256 && integrity.unavailableReason) {
    diagnostics.push(`SHA-256 could not be calculated: ${integrity.unavailableReason}`);
  }
  cancel();
  const archiveId = ctx.archiveId ?? archiveIdFor(ctx.file, integrity.sha256);
  timings.readMs = Date.now() - readStart;
  emit(ctx.onStage, "reading", "done", 1, integrity.sha256 ? `Source read and hashed (SHA-256 ${integrity.sha256.slice(0, 12)}…)` : "Source read (hash unavailable)");

  emit(ctx.onStage, "inspecting", "active", null, "Enumerating files");
  cancel();
  const inspectStart = Date.now();
  const onEntryProgress = (done: number) => {
    cancel();
    if (done === 1 || done % 32 === 0) emit(ctx.onStage, "inspecting", "active", null, `${done.toLocaleString()} files checked`);
  };
  const inspected = input.text
    ? await inspectTranscript(ctx.file, companions, archiveId, limits, cancel, onEntryProgress)
    : await inspectArchive(ctx.file, { bytes: input.bytes, archiveId, limits, signal: ctx.signal, shouldCancel: ctx.shouldCancel, onEntryProgress });
  const { inventory } = inspected;
  const zips = "zips" in inspected ? inspected.zips : undefined;
  cancel();
  timings.inspectMs = Date.now() - inspectStart;
  emit(
    ctx.onStage,
    "inspecting",
    "done",
    1,
    `${inventory.entries.length.toLocaleString()} entries, ${inventory.nestedArchives.length} nested archive(s), max depth ${inventory.maxDepthReached}`,
  );
  if (inventory.violations.length > 0) diagnostics.push(...inventory.violations.map((v) => truncateMiddle(v, 240)));

  emit(ctx.onStage, "identifying-media", "active", null, `${inventory.mediaEntries.length.toLocaleString()} candidate media files`);
  await nextFrame();
  cancel();
  const byCategory = new Map<string, number>();
  for (const entry of inventory.mediaEntries) {
    const key = entry.category ?? "other";
    byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
  }
  emit(
    ctx.onStage,
    "identifying-media",
    "done",
    1,
    byCategory.size > 0
      ? [...byCategory.entries()].map(([k, v]) => `${v.toLocaleString()} ${k}`).join(", ")
      : "No media files in this archive",
  );

  emit(ctx.onStage, "locating-text", "active", null, "Ranking text files");
  const candidates = selectWhatsAppTextEntries(inventory.textEntries);
  await nextFrame();
  cancel();

  if (candidates.length === 0) {
    if (inventory.rejectedEntries.some((e) => e.kind === "text" && e.flags.includes("oversized-entry"))) {
      throw new ArchiveError("too-large", "The conversation text exceeds the configured file limit.");
    }
    emit(ctx.onStage, "locating-text", "failed", null, "No .txt conversation file found");
    throw new ArchiveError(
      "no-conversation-text",
      `The archive holds ${inventory.entries.length.toLocaleString()} file(s) but none of them is a WhatsApp conversation text file.`,
    );
  }
  if (candidates.length > 1) {
    diagnostics.push(`${candidates.length} conversation text files found; each is reconstructed separately`);
  }
  emit(ctx.onStage, "locating-text", "done", 1, `${candidates.length} conversation text file(s) selected`);

  const conversations: ChatDocument[] = [];
  let recognizedText = false;
  const detectionBySource: Record<string, DetectionResult> = {};
  const allUnreferenced = new Map<string, ArchiveEntry>();
  const parseStart = Date.now();

  for (let i = 0; i < candidates.length; i += 1) {
    cancel();
    const candidate = candidates[i];
    const entry = candidate.entry;
    const progress = candidates.length > 1 ? i / candidates.length : null;

    emit(ctx.onStage, "detecting", "active", progress, `Reading ${truncateMiddle(entry.path, 48)}`);
    const container = zips?.get(entry.containerPath);
    const relative = entry.containerPath ? entry.path.slice(entry.containerPath.length + 2) : entry.path;
    const zipFile = container?.file(relative);
    if (!input.text && !zipFile) {
      diagnostics.push(`Could not open ${entry.name} for parsing`);
      continue;
    }
    const size = entry.uncompressedSize ?? 0;
    if (size > limits.maxTextBytes) {
      diagnostics.push(`${entry.name} is ${Math.round(size / 1024 / 1024)} MB, above the ${Math.round(limits.maxTextBytes / 1024 / 1024)} MB text limit; skipped`);
      continue;
    }
    cancel();
    const bytes = input.text ? input.bytes : await readEntry(zipFile!, Math.min(size, limits.maxTextBytes), ctx);
    cancel();
    const decoded = decodeTextBytes(bytes);
    if (decoded.lossy) diagnostics.push(`${entry.name}: ${decoded.encoding} decoding was lossy (${decoded.evidence[decoded.evidence.length - 1]})`);

    // Header sniffing on the real content, used as extra evidence.
    const { hits: headerHits, samples: headerSamples } = recognizeWhatsAppHeaders(decoded.text);
    if (headerHits === 0 && (input.text || !isRecognizedWhatsAppFilename(entry.name))) {
      diagnostics.push(`${entry.name}: skipped because neither its filename nor sampled content identified a WhatsApp export`);
      continue;
    }
    recognizedText = true;
    if (headerHits === 0) {
      diagnostics.push(`${entry.name}: recognized WhatsApp filename, but no timestamp header appeared in the first 50 candidate lines; retained for diagnostic parsing`);
    }

    const override = ctx.overrides?.[`${archiveId}::${entry.path}`] ?? {};
    emit(ctx.onStage, "parsing", "active", null, `Parsing ${truncateMiddle(entry.name, 40)}`);
    cancel();
    const docStart = Date.now();
    const parse = await runSteps(whatsAppSteps({
      text: decoded.text,
      entry,
      siblingNames: inventory.textEntries.map((t) => t.name),
      mediaPresent: inventory.mediaEntries.length > 0,
      encoding: decoded.encoding,
      platform: override.platform ?? "auto",
      dateOrder: override.dateOrder ?? "auto",
      evidence: [
        ...decoded.evidence,
        `${headerHits} of ${headerSamples} sampled candidate lines matched a WhatsApp timestamp header`,
        ...candidate.reasons,
      ],
    }), cancel);
    detectionBySource[entry.path] = parse.detection;

    emit(ctx.onStage, "parsing", "active", candidates.length > 1 ? (i + 0.5) / candidates.length : null, `${parse.stats.messageCount.toLocaleString()} records in ${truncateMiddle(entry.name, 40)}`);

    if (parse.messages.length === 0) {
      diagnostics.push(`${entry.name} produced no records; it is not a conversation export`);
      continue;
    }

    const doc = buildChatDocument(parse, {
      sourceFileName: entry.name,
      sourceFilePath: entry.path,
      idSalt: archiveId,
      parseDurationMs: 0,
      skippedLines: parse.unparsed.length,
      unreferencedMediaCount: 0,
      attachmentsMatched: 0,
      attachmentsMissing: 0,
      attachmentsAmbiguous: 0,
      attachmentsUnsupported: 0,
    });
    doc.importSummary.parseDurationMs = Date.now() - docStart;

    emit(ctx.onStage, "matching", "active", candidates.length > 1 ? i / candidates.length : null, `Matching attachments for ${truncateMiddle(doc.title, 36)}`);
    const associationStart = Date.now();
    const association = await runSteps(associateMediaSteps(doc, inventory), cancel);
    timings.associateMs += Date.now() - associationStart;

    const counts = countAttachments(doc);
    doc.importSummary.attachmentsMatched = counts.matched;
    doc.importSummary.attachmentsMissing = counts.missing;
    doc.importSummary.attachmentsAmbiguous = counts.ambiguous;
    doc.importSummary.attachmentsUnsupported = counts.unsupported;
    doc.importSummary.unreferencedMediaCount = association.unreferenced.length;
    doc.importSummary.diagnostics = [...parse.diagnostics, ...association.diagnostics.slice(0, 40)];
    diagnostics.push(...association.diagnostics.slice(0, 40).map((message) => `${doc.title}: ${message}`));

    for (const entry2 of association.unreferenced) allUnreferenced.set(entry2.id, entry2);
    conversations.push(doc);
    await nextFrame();
  }

  timings.parseMs = Math.max(0, Date.now() - parseStart - timings.associateMs);

  if (conversations.length === 0) {
    emit(ctx.onStage, "parsing", "failed", null, "No conversation could be reconstructed");
    if (!recognizedText) {
      throw new ArchiveError("no-conversation-text", input.text ? "This TXT has no recognizable WhatsApp message headers." : "No readable WhatsApp transcript was identified in the selected ZIP.");
    }
    throw new ArchiveError(
      "empty-conversation",
      "Text files were found but none contained recognizable WhatsApp message records. Check the platform and date settings and try again.",
    );
  }

  emit(ctx.onStage, "preparing", "active", null, `${conversations.length} conversation(s)`);
  await nextFrame();
  cancel();
  const commit = () => {
    if (zips) for (const [containerPath, zip] of zips) registry.registerContainer(containerPath, zip, archiveId);
    if ("loose" in inspected) registry.registerLoose(inspected.loose);
  };
  timings.totalMs = Date.now() - startedAt;
  if (ctx.stageResources) ctx.stageResources(commit);
  else {
    emit(ctx.onStage, "preparing", "done", 1, "Ready");
    cancel();
    commit();
  }

  return {
    archiveId,
    integrity,
    parser: { id: "whatsapp", version: "1.0.0" },
    inventory,
    conversations,
    detectionBySource,
    unmatchedMedia: [...allUnreferenced.values()],
    timings,
    diagnostics,
  };
}

function countAttachments(doc: ChatDocument) {
  let matched = 0;
  let missing = 0;
  let ambiguous = 0;
  let unsupported = 0;
  for (const m of doc.messages) {
    for (const a of m.attachments) {
      if (a.status === "matched") matched += 1;
      else if (a.status === "missing") missing += 1;
      else if (a.status === "ambiguous") ambiguous += 1;
      else unsupported += 1;
    }
  }
  return { matched, missing, ambiguous, unsupported };
}
