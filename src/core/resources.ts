/**
 * Controlled Blob reference layer.
 *
 * Media is never fully extracted during inventory: bytes and object URLs are
 * created on demand, cached, counted, and revoked when the session is cleared.
 * Message objects only ever hold entry ids, not buffers.
 */

import { readEntry } from "./archive";
import type JSZip from "jszip";
import type { ArchiveEntry } from "./types";

interface CacheRecord {
  url: string;
  size: number;
}

export class ResourceRegistry {
  private loose = new Map<string, File>();
  registerLoose(files: Map<string, File>): void {
    for (const [id, file] of files) this.loose.set(id, file);
  }

  private zips = new Map<string, JSZip>();
  private urls = new Map<string, CacheRecord>();
  private dataUrls = new Map<string, string>();
  private bytesHeld = 0;
  private extractedCount = 0;

  private static key(archiveId: string | undefined, containerPath: string): string {
    return `${archiveId ?? ""}|${containerPath}`;
  }

  registerContainer(containerPath: string, zip: JSZip, archiveId?: string): void {
    this.zips.set(ResourceRegistry.key(archiveId, containerPath), zip);
  }

  private zipFor(entry: ArchiveEntry): JSZip | undefined {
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
      objectUrls: this.urls.size,
      bytesHeld: this.bytesHeld,
      extracted: this.extractedCount,
      containers: this.zips.size,
    };
  }

  async getBlob(entry: ArchiveEntry): Promise<Blob | null> {
    if (entry.flags.some((flag) => ["not-extracted", "oversized-entry", "suspicious-ratio", "path-traversal", "unreadable"].includes(flag))) return null;
    const file = this.loose.get(entry.id);
    if (file) return file.slice(0, file.size, entry.mime ?? "application/octet-stream");
    const zip = this.zipFor(entry);
    if (!zip) return null;
    // JSZip stores entries under the path relative to their own container.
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
    const cached = this.dataUrls.get(entry.id);
    if (cached) return cached;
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
    if (dataUrl) this.dataUrls.set(entry.id, dataUrl);
    return dataUrl;
  }

  revokeEntry(entryId: string): void {
    const record = this.urls.get(entryId);
    if (record) {
      URL.revokeObjectURL(record.url);
      this.bytesHeld -= record.size;
      this.urls.delete(entryId);
    }
    this.dataUrls.delete(entryId);
  }

  revokeAll(): void {
    for (const record of this.urls.values()) URL.revokeObjectURL(record.url);
    this.urls.clear();
    this.dataUrls.clear();
    this.zips.clear();
    this.loose.clear();
    this.bytesHeld = 0;
    this.extractedCount = 0;
  }
}

export const registry = new ResourceRegistry();
