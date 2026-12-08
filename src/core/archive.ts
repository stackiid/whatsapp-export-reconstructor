/**
 * Safe archive inspection and controlled extraction.
 *
 * Everything in here treats ZIP contents as hostile input: path traversal is
 * rejected, entry counts / sizes / compression ratios are bounded, nesting
 * depth is capped, and active content (HTML, JS, SVG) is never rendered.
 */

import JSZip from "jszip";
import {
  DEFAULT_LIMITS,
  type ArchiveEntry,
  type ArchiveInventory,
  type EntryFlag,
  type ResourceLimits,
} from "./types";
import {
  MIN_SNIFF_BYTES,
  categoryFromExtension,
  detectSignature,
  isLikelySticker,
  mimeFromExtension,
} from "./signatures";

export class ArchiveError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "ArchiveError";
  }
}

/**
 * JSZip exposes decompressed sizes on an internal field that is not part of
 * its public typings. This is the only place in the codebase that reaches into
 * it, and it degrades gracefully when the shape changes.
 */
interface JSZipInternalData {
  compressedSize?: number;
  uncompressedSize?: number;
  crc32?: number;
}
interface JSZipStreamLike<T> {
  on(event: "data" | "end" | "error", cb: (value: T) => void): JSZipStreamLike<T>;
  pause(): void;
  resume(): void;
}
interface JSZipObjectWithInternal {
  _data?: JSZipInternalData;
  dir: boolean;
  name: string;
  internalStream?: (type: "uint8array") => JSZipStreamLike<Uint8Array>;
}

function internalSizes(entry: JSZip.JSZipObject): { compressed?: number; uncompressed?: number; crc32?: number } {
  const internal = entry as unknown as JSZipObjectWithInternal;
  return {
    compressed: internal._data?.compressedSize,
    uncompressed: internal._data?.uncompressedSize,
    crc32: internal._data?.crc32,
  };
}

export function isZipFile(file: File | Blob): boolean {
  return file.size >= 4;
}

export async function readZipSignature(file: File | Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
}

export function isUnsafePath(path: string): boolean {
  if (path.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(path)) return true;
  const segments = path.split(/[\\/]/);
  return segments.some((s) => s === "..");
}

export function safeBasename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

export function extensionOf(name: string): string {
  const base = safeBasename(name);
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx + 1).toLowerCase();
}

/** Read only the leading bytes of an entry so inventory sniffing stays cheap. */
export async function sniffHeader(zip: JSZip, path: string, want = MIN_SNIFF_BYTES): Promise<Uint8Array | null> {
  const entry = zip.file(path);
  if (!entry) return null;
  const sizes = internalSizes(entry);
  const uncompressed = sizes.uncompressed ?? 0;

  if (uncompressed > 0 && uncompressed <= want * 64) {
    try {
      const full = await entry.async("uint8array");
      return full.subarray(0, want);
    } catch {
      return null;
    }
  }

  // Stream and stop as soon as the header bytes arrive; avoids decompressing
  // hundreds of megabytes just to identify a file type.
  return await new Promise<Uint8Array | null>((resolve) => {
    let settled = false;
    const chunks: Uint8Array[] = [];
    let total = 0;
    // DOM and Node typings disagree about the timer handle type; the value is
    // only ever passed back to clearTimeout, so it is kept opaque.
    let timer: number | undefined;
    const finish = (value: Uint8Array | null) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      try {
        stream.pause();
      } catch {
        /* stream already closed */
      }
      resolve(value);
    };
    const internal = entry as unknown as JSZipObjectWithInternal;
    let stream: JSZipStreamLike<Uint8Array>;
    try {
      if (!internal.internalStream) {
        resolve(null);
        return;
      }
      stream = internal.internalStream("uint8array");
    } catch {
      resolve(null);
      return;
    }
    timer = setTimeout(() => {
      if (chunks.length === 0) finish(null);
      else finish(concat(chunks, total).subarray(0, want));
    }, 4000) as unknown as number;
    stream.on("data", (chunk: Uint8Array) => {
      chunks.push(chunk);
      total += chunk.length;
      if (total >= want) finish(concat(chunks, total).subarray(0, want));
    });
    stream.on("error", () => finish(chunks.length ? concat(chunks, total).subarray(0, want) : null));
    stream.on("end", () => finish(chunks.length ? concat(chunks, total).subarray(0, want) : null));
    stream.resume();
  });
}

function concat(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function stableId(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
    h2 = Math.imul(h2 + code + i, 2246822519) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

export interface InspectOptions {
  /** Scopes entry ids so several archives can coexist in one session. */
  archiveId?: string;
  limits?: ResourceLimits;
  onEntryProgress?: (done: number, total: number) => void;
  shouldCancel?: () => boolean;
}

export interface InspectResult {
  inventory: ArchiveInventory;
  /** zip instances keyed by container path ("" = the archive the user picked). */
  zips: Map<string, JSZip>;
}

/**
 * Inspects the archive and every nested archive within the allowed depth.
 * Nothing except the header bytes of media files is decompressed here.
 */
export async function inspectArchive(file: File, options: InspectOptions = {}): Promise<InspectResult> {
  const limits: ResourceLimits = { ...DEFAULT_LIMITS, ...options.limits };

  if (file.size > limits.maxArchiveBytes) {
    throw new ArchiveError(
      "too-large",
      `Archive is ${formatBytes(file.size)} but this device profile allows up to ${formatBytes(limits.maxArchiveBytes)}. Raise the limit in Settings or import a smaller export.`,
    );
  }
  if (!(await readZipSignature(file))) {
    throw new ArchiveError(
      "not-a-zip",
      "The selected file is not a ZIP archive. WhatsApp exports a chat as a .zip file; if you have an uncompressed folder, zip it first.",
    );
  }

  let root: JSZip;
  try {
    root = await JSZip.loadAsync(file, { checkCRC32: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/password|encrypted/i.test(message)) {
      throw new ArchiveError("corrupt-archive", `This archive is password protected and cannot be opened in the browser: ${message}`);
    }
    throw new ArchiveError("corrupt-archive", `The ZIP central directory could not be read: ${message}`);
  }

  const zips = new Map<string, JSZip>([["", root]]);
  const entries: ArchiveEntry[] = [];
  const nested: ArchiveInventory["nestedArchives"] = [];
  const violations: string[] = [];
  const globalFlags = new Set<EntryFlag>();
  let totalUncompressed = 0;
  let maxDepth = 0;

  const queue: { zip: JSZip; containerPath: string; depth: number }[] = [
    { zip: root, containerPath: "", depth: 0 },
  ];

  let processed = 0;
  const countsByPath = new Map<string, number>();

  while (queue.length > 0) {
    if (options.shouldCancel?.()) throw new ArchiveError("cancelled", "Import cancelled by user.");
    const { zip, containerPath, depth } = queue.shift()!;
    maxDepth = Math.max(maxDepth, depth);

    const pending: JSZip.JSZipObject[] = [];
    zip.forEach((_relativePath, entry) => {
      if (entry.dir) return;
      pending.push(entry);
    });

    if (entries.length + pending.length > limits.maxEntries) {
      violations.push(
        `Entry limit reached: archive contains more than ${limits.maxEntries.toLocaleString()} files. Only the first ${limits.maxEntries.toLocaleString()} were inventoried.`,
      );
    }

    for (const entry of pending) {
      if (options.shouldCancel?.()) throw new ArchiveError("cancelled", "Import cancelled by user.");
      if (entries.length >= limits.maxEntries) break;

      const logicalPath = containerPath ? `${containerPath}//${entry.name}` : entry.name;
      const flags: EntryFlag[] = [];
      const unsafe = isUnsafePath(entry.name);
      if (unsafe) {
        flags.push("path-traversal");
        globalFlags.add("path-traversal");
        violations.push(`Rejected unsafe entry path: ${truncateMiddle(entry.name, 80)}`);
      }

      const sizes = internalSizes(entry);
      const uncompressed = sizes.uncompressed;
      const compressed = sizes.compressed ?? entry.name.length;
      const ratio = uncompressed && compressed > 0 ? uncompressed / compressed : undefined;

      if (uncompressed !== undefined && uncompressed > limits.maxEntryUncompressedBytes) {
        flags.push("oversized-entry");
        globalFlags.add("oversized-entry");
        violations.push(
          `Entry exceeds the ${formatBytes(limits.maxEntryUncompressedBytes)} per-file limit and was not extracted: ${safeBasename(entry.name)}`,
        );
      }
      if (ratio !== undefined && ratio > limits.maxCompressionRatio && (uncompressed ?? 0) > 1024 * 1024) {
        flags.push("suspicious-ratio");
        globalFlags.add("suspicious-ratio");
        violations.push(
          `Compression ratio ${Math.round(ratio)}:1 looks like a decompression bomb and was not extracted: ${safeBasename(entry.name)}`,
        );
      }
      if (uncompressed !== undefined) {
        totalUncompressed += uncompressed;
        if (totalUncompressed > limits.maxTotalUncompressedBytes && !flags.includes("not-extracted")) {
          flags.push("not-extracted");
          globalFlags.add("not-extracted");
        }
      }

      const ext = extensionOf(entry.name);
      const name = safeBasename(entry.name);
      let kind: ArchiveEntry["kind"] = "unknown";
      let mime = mimeFromExtension(ext);
      let category = categoryFromExtension(ext, name);

      if (ext === "zip") kind = "archive";
      else if (ext === "txt") kind = "text";
      else if (category) kind = "media";

      let signatureVerified = false;
      const blocked = flags.includes("path-traversal") || flags.includes("not-extracted") || flags.includes("oversized-entry") || flags.includes("suspicious-ratio");

      if (!blocked) {
        const header = await sniffHeader(zip, entry.name);
        if (header && header.length > 0) {
          const sig = detectSignature(header);
          if (sig.mime) {
            mime = sig.mime;
            signatureVerified = true;
            if (sig.category) {
              category = isLikelySticker(name, sig.mime) ? "sticker" : sig.category;
            }
            if (sig.activeContent) {
              flags.push("active-content");
              globalFlags.add("active-content");
            }
            if (ext && sig.mime && !mimeMatchesExtension(sig.mime, ext)) {
              flags.push("signature-mismatch");
              globalFlags.add("signature-mismatch");
              // Bytes that are not media (HTML, script, text) behind a media extension must not be listed as media.
              if (!sig.category && !sig.isArchive && sig.mime !== "text/plain") {
                kind = "unknown";
                category = undefined;
              }
            }
            if (sig.isArchive) kind = "archive";
            else if (sig.mime === "text/plain") kind = "text";
            else if (sig.category) kind = "media";
          } else if (sig.label === "Plain text") {
            kind = ext === "txt" ? "text" : "unknown";
            mime = "text/plain";
            signatureVerified = true;
          }
        } else if (kind === "media") {
          mime = mimeFromExtension(ext);
        }
      }

      const record: ArchiveEntry = {
        id: stableId(options.archiveId ? `${options.archiveId}::${logicalPath}` : logicalPath),
        archiveId: options.archiveId,
        crc32: sizes.crc32,
        path: logicalPath,
        name,
        extension: ext,
        depth,
        containerPath,
        kind,
        category,
        mime,
        signatureVerified,
        compressedSize: compressed,
        uncompressedSize: uncompressed,
        ratio,
        flags,
      };

      const key = name.toLowerCase();
      const seen = (countsByPath.get(key) ?? 0) + 1;
      countsByPath.set(key, seen);
      if (seen > 1) {
        record.duplicateGroup = seen;
        record.flags.push("duplicate-name");
        globalFlags.add("duplicate-name");
      }
      entries.push(record);
      processed += 1;
      options.onEntryProgress?.(processed, pending.length);

      if (kind === "archive" && !blocked) {
        if (depth + 1 > limits.maxNestingDepth) {
          violations.push(`Nested archive skipped (depth limit ${limits.maxNestingDepth}): ${truncateMiddle(logicalPath, 80)}`);
          continue;
        }
        if ((uncompressed ?? 0) > limits.maxEntryUncompressedBytes) {
          violations.push(`Nested archive skipped (size limit): ${truncateMiddle(logicalPath, 80)}`);
          continue;
        }
        try {
          const bytes = await zip.file(entry.name)?.async("uint8array");
          if (bytes) {
            const inner = await JSZip.loadAsync(bytes);
            zips.set(logicalPath, inner);
            let innerCount = 0;
            inner.forEach((_p, e) => {
              if (!e.dir) innerCount += 1;
            });
            nested.push({ path: logicalPath, depth: depth + 1, entryCount: innerCount });
            queue.push({ zip: inner, containerPath: logicalPath, depth: depth + 1 });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          violations.push(`Nested archive could not be opened (${truncateMiddle(message, 120)}): ${safeBasename(entry.name)}`);
        }
      }
    }
  }

  if (totalUncompressed > limits.maxTotalUncompressedBytes) {
    violations.push(
      `Total uncompressed size ${formatBytes(totalUncompressed)} exceeds the ${formatBytes(limits.maxTotalUncompressedBytes)} safety limit. Oversized entries were skipped rather than extracted.`,
    );
    globalFlags.add("not-extracted");
  }

  const inventory: ArchiveInventory = {
    fileName: file.name,
    fileSize: file.size,
    validZip: true,
    entries,
    nestedArchives: nested,
    maxDepthReached: maxDepth,
    totalUncompressedBytes: totalUncompressed,
    textEntries: entries.filter((e) => e.kind === "text" && !e.flags.includes("path-traversal")),
    mediaEntries: entries.filter((e) => (e.kind === "media" || e.kind === "unknown") && !e.flags.includes("path-traversal") && e.extension !== "zip"),
    rejectedEntries: entries.filter((e) => e.flags.includes("path-traversal") || e.flags.includes("not-extracted")),
    flags: [...globalFlags],
    limitsApplied: limits,
    violations,
    archiveId: options.archiveId,
    duplicateContent: findDuplicateContent(entries),
  };

  return { inventory, zips };
}

/**
 * Only genuinely equivalent container/extension pairs pass. A PNG signature on
 * a .jpg name is a mismatch and is reported, because MIME spoofing is part of
 * the threat model.
 */
export function mimeMatchesExtension(mime: string, ext: string): boolean {
  const expected = mimeFromExtension(ext);
  if (!expected) return true;
  if (expected === mime) return true;
  if (mime === "image/jpeg" && ["jpeg", "jpe", "jpg"].includes(ext)) return true;
  if (mime === "video/mp4" && ["m4v", "mov", "3gp", "mp4"].includes(ext)) return true;
  if (mime === "video/quicktime" && ["mov", "mp4", "m4v"].includes(ext)) return true;
  if (mime === "audio/ogg" && ["opus", "ogg", "oga"].includes(ext)) return true;
  if (mime === "audio/mp4" && ["m4a", "mp4"].includes(ext)) return true;
  if (mime === "text/plain" && ["txt", "csv"].includes(ext)) return true;
  if (mime === "application/x-cfbf" && ["doc", "xls", "ppt"].includes(ext)) return true;
  return false;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "unknown";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function truncateMiddle(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = Math.floor((max - 1) / 2);
  return `${text.slice(0, keep)}…${text.slice(text.length - keep)}`;
}

/**
 * Probable duplicate content: identical uncompressed size AND identical CRC-32
 * recorded in the ZIP directory. CRC-32 is not collision resistant, so this is
 * reported as "probable"; nothing is ever merged or deleted automatically.
 * Zero-byte files and entries without a recorded CRC are ignored.
 */
export function findDuplicateContent(entries: ArchiveEntry[]): ArchiveInventory["duplicateContent"] {
  const groups = new Map<string, { size: number; crc32: number; paths: string[] }>();
  for (const entry of entries) {
    if (entry.crc32 === undefined || !entry.uncompressedSize) continue;
    if (entry.flags.includes("path-traversal")) continue;
    const key = `${entry.uncompressedSize}:${entry.crc32}`;
    const group = groups.get(key) ?? { size: entry.uncompressedSize, crc32: entry.crc32, paths: [] };
    group.paths.push(entry.path);
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.paths.length > 1);
}
