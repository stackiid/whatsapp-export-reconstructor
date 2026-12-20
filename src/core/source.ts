import { ArchiveError, extensionOf, formatBytes, safeBasename, stableId } from "./archive";
import { MAX_HASH_BYTES, sha256OfBytes } from "./integrity";
import { categoryFromExtension, detectSignature, isLikelySticker, mimeFromExtension, MIN_SNIFF_BYTES } from "./signatures";
import type { ArchiveEntry, ArchiveIntegrity, ArchiveInventory, ResourceLimits } from "./types";

export type SourceRead = { integrity: ArchiveIntegrity } & (
  | { bytes: Uint8Array; text: boolean }
  | { bytes: undefined; text: false }
);

export function validateSource(file: File, companions: File[], limits: ResourceLimits): boolean {
  if (file.size === 0) throw new ArchiveError("empty-conversation", "The selected file contains zero bytes.");
  const text = extensionOf(file.name) === "txt";
  const cap = text ? Math.min(limits.maxTextBytes, limits.maxEntryUncompressedBytes, limits.maxTotalUncompressedBytes) : limits.maxArchiveBytes;
  if (file.size > cap) throw new ArchiveError("too-large", `This ${text ? "transcript" : "archive"} exceeds the ${formatBytes(cap)} limit.`);
  if (!text && companions.length) throw new ArchiveError("no-conversation-text", "Choose companion files for a single TXT transcript.");
  if (companions.length + 1 > limits.maxEntries) throw new ArchiveError("too-many-entries", "Too many companion files.");
  let total = file.size;
  for (const item of companions) {
    const ext = extensionOf(item.name);
    if (!categoryFromExtension(ext, item.name)) throw new ArchiveError("no-conversation-text", `Choose media or documents for this transcript. ${item.name} is not a supported companion.`);
    total += item.size;
    if (item.size > limits.maxEntryUncompressedBytes || total > limits.maxTotalUncompressedBytes) {
      throw new ArchiveError("too-large", "The selected files exceed the per-file or combined size limit. Choose fewer or smaller attachments.");
    }
  }
  return text;
}

/** Read once, passing the same bytes to the hash and the ZIP or text decoder.
 * Slice large files so the browser can process cancellation between reads. */
export async function readSource(
  file: File, companions: File[], limits: ResourceLimits, check: () => void,
  progress: (read: number) => void, known?: ArchiveIntegrity,
): Promise<SourceRead> {
  const text = validateSource(file, companions, limits);
  check();
  // Leave large ZIPs file-backed. A 2 GiB buffer would exhaust many phones
  // before the first entry was checked. Loose transcripts still need decoding.
  if (!text && file.size > MAX_HASH_BYTES) {
    return { text: false, bytes: undefined, integrity: known ?? {
      unavailableReason: "Above the separate 64 MiB SHA-256 limit. Duplicate detection is unavailable.",
    } };
  }
  const chunkSize = 1024 * 1024;
  const bytes = file.size <= chunkSize ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array(file.size);
  for (let offset = 0; file.size > chunkSize && offset < file.size; offset += chunkSize) {
    check();
    const chunk = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    bytes.set(chunk, offset);
    progress(offset + chunk.length);
  }
  check();
  if (known) return { bytes, text, integrity: known };
  if (file.size > MAX_HASH_BYTES) return { bytes, text, integrity: { unavailableReason: "Above the separate 64 MiB SHA-256 limit. Duplicate detection is unavailable." } };
  let integrity: ArchiveIntegrity;
  try {
    integrity = { sha256: await sha256OfBytes(bytes) };
  } catch (error) {
    integrity = { unavailableReason: error instanceof Error ? error.message : "SHA-256 unavailable." };
  }
  check();
  return { bytes, text, integrity };
}

/** A loose TXT is the only transcript. Companion files stay separate and
 * are never persisted or silently treated as another conversation. */
export async function inspectTranscript(
  file: File, companions: File[], archiveId: string, limits: ResourceLimits,
  check: () => void, progress: (done: number) => void,
): Promise<{ inventory: ArchiveInventory; loose: Map<string, File> }> {
  const name = safeBasename(file.name);
  const transcript: ArchiveEntry = {
    archiveId, id: stableId(`${archiveId}::${name}`), path: name, name, extension: "txt", depth: 0, containerPath: "",
    kind: "text", mime: "text/plain", signatureVerified: false, compressedSize: file.size, uncompressedSize: file.size, flags: [],
  };
  const loose = new Map<string, File>();
  const mediaEntries: ArchiveEntry[] = [];
  let total = file.size;
  progress(1);
  for (const [i, item] of companions.entries()) {
    check();
    const base = safeBasename(item.name);
    const ext = extensionOf(base);
    const signature = detectSignature(new Uint8Array(await item.slice(0, MIN_SNIFF_BYTES).arrayBuffer()));
    check();
    const id = stableId(`${archiveId}::media/${i}/${base}`);
    const mime = signature.mime ?? mimeFromExtension(ext);
    const category = isLikelySticker(base, mime) ? "sticker" : signature.category ?? categoryFromExtension(ext, base);
    mediaEntries.push({
      id, archiveId, path: base, name: base, extension: ext, depth: 0, containerPath: "", kind: "media",
      category, mime, signatureVerified: Boolean(signature.mime), compressedSize: item.size, uncompressedSize: item.size,
      flags: signature.activeContent ? ["active-content"] : [],
    });
    loose.set(id, item);
    total += item.size;
    progress(i + 2);
  }
  return {
    loose,
    inventory: {
      fileName: file.name, fileSize: file.size, validZip: false, archiveId,
      entries: [transcript, ...mediaEntries], textEntries: [transcript], mediaEntries, rejectedEntries: [],
      totalUncompressedBytes: total, nestedArchives: [], maxDepthReached: 0, limitsApplied: limits,
      flags: [...new Set(mediaEntries.flatMap((item) => item.flags))], duplicateContent: [], violations: [],
    },
  };
}
