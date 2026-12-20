/**
 * Controlled Blob reference layer.
 *
 * Media is never fully extracted during inventory: bytes and object URLs are
 * created on demand, cached, counted, and revoked when the session is cleared.
 * Message objects only ever hold entry ids, not buffers.
 */

import { readEntry } from "./archive";
import type { ArchiveContainer } from "./archive";
import type { ArchiveEntry } from "./types";

/** Some media engines never emit an error for a truncated MP4. Inspect only
 * the first two box headers, leaving codecs and unfamiliar layouts to the
 * browser. A zero length extends to EOF. A length of one uses 64 bits. */
export async function truncatedMp4(blob: Blob) {
  const view = new DataView(await blob.slice(0, 4096).arrayBuffer());
  if (view.byteLength < 8 || view.getUint32(4) !== 0x66747970) return false; // ftyp
  let offset = 0;
  for (let i = 0; i < 2 && offset < blob.size; i++) {
    if (offset + 8 > blob.size) return true;
    if (offset + 8 > view.byteLength) return false;
    const size = view.getUint32(offset);
    if (size === 0) return false;
    if (size === 1) {
      if (offset + 16 > blob.size) return true;
      if (offset + 16 > view.byteLength) return false;
      const extended = view.getBigUint64(offset + 8);
      if (extended < 16n || extended > BigInt(blob.size - offset)) return true;
      offset += Number(extended);
    } else {
      if (size < 8 || size > blob.size - offset) return true;
      offset += size;
    }
  }
  return false;
}

/** Start at most two concurrent preview extractions or image decodes.
 * A queued item checks its consumer again before it allocates a Blob. */
class PreviewQueue {
  private busy = 0;
  private waiting: (() => void)[] = [];
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.busy >= 2) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.busy++;
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.busy--;
    }
  }
}
interface Preview {
  refs: number;
  ready: Promise<string | null>;
  url?: string;
  size: number;
}

interface CacheRecord {
  url: string;
  size: number;
}

export class ResourceRegistry {
  private loose = new Map<string, File>();
  registerLoose(files: Map<string, File>): void {
    for (const [id, file] of files) this.loose.set(id, file);
  }

  private zips = new Map<string, ArchiveContainer>();
  private urls = new Map<string, CacheRecord>();
  private queue = new PreviewQueue();
  private previews = new Map<string, Preview>();

  releaseLoose(id: string) {
    this.loose.delete(id);
    this.revokeEntry(id);
  }

  /** One lease per mounted consumer. Thumbnails never replace the file used for downloads. */
  acquire(entry: ArchiveEntry, mode: "thumbnail" | "image" | "file" = "file") {
    const key = `${mode}:${entry.id}`;
    let preview = this.previews.get(key);
    if (!preview) {
      const pending: Preview = { refs: 0, ready: Promise.resolve(null), size: 0 };
      const owner = this.sourceFor(entry);
      this.previews.set(key, pending);
      const live = () => this.previews.get(key) === pending && owner === this.sourceFor(entry);
      pending.ready = this.queue
        .run(async () => {
          if (!live()) return null;
          const blob = await this.getBlob(entry);
          if (!blob || !live()) return null;
          if (mode === "file" && entry.mime === "video/mp4" && (await truncatedMp4(blob))) return null;
          if (!live()) return null;
          let url = URL.createObjectURL(blob),
            size = blob.size;
          try {
            if (mode !== "file" && typeof Image !== "undefined") {
              const img = new Image();
              img.src = url;
              await img.decode();
              if (!live()) return null;
              if (mode === "thumbnail" && Math.max(img.naturalWidth, img.naturalHeight) > 360) {
                const k = 360 / Math.max(img.naturalWidth, img.naturalHeight);
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(k * img.naturalWidth));
                canvas.height = Math.max(1, Math.round(k * img.naturalHeight));
                const context = canvas.getContext("2d");
                if (context) {
                  context.drawImage(img, 0, 0, canvas.width, canvas.height);
                  const thumb = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
                  if (!live()) return null;
                  if (thumb) {
                    URL.revokeObjectURL(url);
                    url = URL.createObjectURL(thumb);
                    size = thumb.size;
                  }
                }
              }
            }
            if (!live()) return null;
            pending.url = url;
            pending.size = size;
            this.bytesHeld += size;
            return url;
          } finally {
            if (!pending.url) URL.revokeObjectURL(url);
          }
        })
        .catch(() => null);
      preview = pending;
    }
    preview.refs++;
    let released = false;
    return {
      ready: preview.ready,
      release: () => {
        if (released) return;
        released = true;
        if (--preview.refs === 0 && this.previews.get(key) === preview) this.dropPreview(key);
      },
    };
  }

  private dropPreview(key: string) {
    const item = this.previews.get(key);
    if (item?.url) {
      URL.revokeObjectURL(item.url);
      this.bytesHeld -= item.size;
    }
    this.previews.delete(key);
  }

  private bytesHeld = 0;
  private extractedCount = 0;

  private static key(archiveId: string | undefined, containerPath: string): string {
    return `${archiveId ?? ""}|${containerPath}`;
  }

  registerContainer(containerPath: string, zip: ArchiveContainer, archiveId?: string): void {
    this.zips.set(ResourceRegistry.key(archiveId, containerPath), zip);
  }

  private zipFor(entry: ArchiveEntry): ArchiveContainer | undefined {
    return this.zips.get(ResourceRegistry.key(entry.archiveId, entry.containerPath));
  }

  /** Releases containers, object URLs and cached data for one archive only. */
  releaseArchive(archiveId: string, entryIds: Iterable<string>): void {
    for (const id of entryIds) {
      this.loose.delete(id);
      this.revokeEntry(id);
    }
    const prefix = `${archiveId}|`;
    for (const key of this.zips.keys()) if (key.startsWith(prefix)) this.zips.delete(key);
  }

  get stats(): { objectUrls: number; bytesHeld: number; extracted: number; containers: number } {
    return {
      objectUrls: this.urls.size + [...this.previews.values()].filter((p) => p.url).length,
      bytesHeld: this.bytesHeld,
      extracted: this.extractedCount,
      containers: this.zips.size,
    };
  }

  async getBlob(entry: ArchiveEntry): Promise<Blob | null> {
    if (
      entry.flags.some((flag) =>
        ["not-extracted", "oversized-entry", "suspicious-ratio", "path-traversal", "unreadable"].includes(flag),
      )
    )
      return null;
    const file = this.loose.get(entry.id);
    if (file) return file.slice(0, file.size, entry.mime ?? "application/octet-stream");
    const zip = this.zipFor(entry);
    if (!zip) return null;
    // ArchiveContainer stores entries under the path relative to their own container.
    const relative = entry.containerPath ? entry.path.slice(entry.containerPath.length + 2) : entry.path;
    const resolved = zip.file(relative);
    if (!resolved) return null;
    try {
      const bytes = await readEntry(resolved, entry.uncompressedSize ?? 0, { shouldCancel: () => zip !== this.zipFor(entry) });
      if (zip !== this.zipFor(entry)) return null;
      this.extractedCount += 1;
      return new Blob([bytes as unknown as BlobPart], { type: entry.mime ?? "application/octet-stream" });
    } catch {
      return null;
    }
  }

  private sourceFor(entry: ArchiveEntry) {
    return this.loose.get(entry.id) ?? this.zipFor(entry);
  }

  async getObjectUrl(entry: ArchiveEntry): Promise<string | null> {
    const owner = this.sourceFor(entry);
    const cached = this.urls.get(entry.id);
    if (cached) return cached.url;
    const blob = await this.getBlob(entry);
    if (!blob || owner !== this.sourceFor(entry)) return null;
    const existing = this.urls.get(entry.id);
    if (existing) return existing.url;
    const url = URL.createObjectURL(blob);
    this.urls.set(entry.id, { url, size: blob.size });
    this.bytesHeld += blob.size;
    return url;
  }

  async getDataUrl(entry: ArchiveEntry, maxBytes = 12 * 1024 * 1024): Promise<string | null> {
    const owner = this.sourceFor(entry);
    if ((entry.uncompressedSize ?? 0) > maxBytes) return null;
    const blob = await this.getBlob(entry);
    if (!blob || blob.size > maxBytes) return null;
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (owner !== this.sourceFor(entry)) return null;
    return dataUrl;
  }

  revokeEntry(entryId: string): void {
    const record = this.urls.get(entryId);
    if (record) {
      URL.revokeObjectURL(record.url);
      this.bytesHeld -= record.size;
      this.urls.delete(entryId);
    }
    for (const mode of ["thumbnail", "image", "file"]) this.dropPreview(`${mode}:${entryId}`);
  }

  revokeAll(): void {
    for (const record of this.urls.values()) URL.revokeObjectURL(record.url);
    this.urls.clear();
    for (const key of this.previews.keys()) this.dropPreview(key);
    this.zips.clear();
    this.loose.clear();
    this.bytesHeld = 0;
    this.extractedCount = 0;
  }
}

export const registry = new ResourceRegistry();
