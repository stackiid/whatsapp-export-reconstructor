import { finish, type Steps } from "./importWork";
/**
 * Media association engine.
 *
 * Matching is evidence based: an attachment is only linked to an archive file
 * when the export names that file. "… omitted" markers are reported as missing
 * rather than matched against a plausible-looking file.
 */

import { normalizeForKey } from "./decoding";
import { BROWSER_RENDERABLE } from "./signatures";
import type { ArchiveEntry, ArchiveInventory, AttachmentCategory, ChatDocument, ChatMessage, MessageType } from "./types";

export interface AssociationResult {
  matched: number;
  missing: number;
  ambiguous: number;
  unsupported: number;
  unreferenced: ArchiveEntry[];
  diagnostics: string[];
}

const categoryFromEntry = (entry: ArchiveEntry): AttachmentCategory | undefined => entry.category;

/** Exact archive-path normalization preserves case and accents so distinct valid paths never collapse. */
function normalizeArchivePath(value: string): string {
  return stripPathControls(value).normalize("NFC");
}

function stripPathControls(value: string): string {
  return value.replace(/[^ -~\u0080-\uffff]/g, "");
}

function typeForCategory(category: AttachmentCategory, mime?: string): MessageType {
  if (category === "sticker") return "sticker";
  if (category === "image") return mime === "image/gif" ? "gif" : "image";
  if (category === "video") return mime === "image/gif" ? "gif" : "video";
  if (category === "audio") return "audio";
  if (category === "document") return "document";
  return "unknown";
}

export function associateMedia(doc: ChatDocument, inventory: ArchiveInventory): AssociationResult {
  return finish(associateMediaSteps(doc, inventory));
}

export function* associateMediaSteps(doc: ChatDocument, inventory: ArchiveInventory): Steps<AssociationResult> {
  const byName = new Map<string, ArchiveEntry[]>();
  const usable = inventory.mediaEntries.filter(
    (e) => !e.flags.includes("path-traversal") && !e.flags.includes("not-extracted"),
  );

  for (const entry of usable) {
    const key = normalizeForKey(entry.name);
    const list = byName.get(key) ?? [];
    list.push(entry);
    byName.set(key, list);
  }

  const used = new Set<string>();
  const diagnostics: string[] = [];
  let matched = 0;
  let missing = 0;
  let ambiguous = 0;
  let unsupported = 0;

  for (const [i, message] of doc.messages.entries()) {
    if (i % 64 === 0) yield;
    if (message.attachments.length === 0) continue;
    for (const attachment of message.attachments) {
      if (!attachment.filename) {
        attachment.status = "missing";
        missing += 1;
        continue;
      }
      const key = normalizeForKey(attachment.filename);
      // A path-bearing reference is stronger evidence than a basename. Only an
      // exact normalized path may disambiguate duplicate basenames.
      const pathCandidates = attachment.filename.includes("/")
        ? usable.filter((entry) => normalizeArchivePath(entry.path) === normalizeArchivePath(attachment.filename))
        : [];
      let candidates = pathCandidates.length > 0 ? pathCandidates : byName.get(key) ?? [];
      if (candidates.length === 0) {
        // Suffix match handles exports that store media in subfolders.
        candidates = usable.filter((entry) => normalizeForKey(entry.path).endsWith(`/${key}`) || normalizeForKey(entry.path) === key);
      }
      if (candidates.length === 0) {
        attachment.status = "missing";
        attachment.statusReason = "No file with this name exists in the archive (export was probably created without media, or the file was removed)";
        missing += 1;
        continue;
      }

      if (candidates.length > 1) {
        attachment.status = "ambiguous";
        attachment.candidateEntryIds = candidates.map((candidate) => candidate.id);
        attachment.statusReason = `${candidates.length} archive files share this filename. Their sizes or matching basenames cannot prove which file belongs to this message. No file was attached.`;
        diagnostics.push(`Ambiguous attachment (${candidates.length} candidate paths): ${attachment.filename}`);
        for (const candidate of candidates) used.add(candidate.id);
        ambiguous += 1;
        continue;
      }

      const chosen = candidates[0];
      attachment.candidateEntryIds = undefined;

      const entryCategory = categoryFromEntry(chosen);
      if (entryCategory && entryCategory !== attachment.category) {
        diagnostics.push(
          `Signature disagrees with the reference for ${attachment.filename}: export says ${attachment.category}, file signature says ${entryCategory}. The signature was used.`,
        );
        attachment.category = entryCategory;
        const newType = typeForCategory(entryCategory, chosen.mime);
        if (message.attachments[0] === attachment && !message.isSystemEvent) message.type = newType;
      }

      attachment.entryId = chosen.id;
      attachment.originalPath = chosen.path;
      attachment.size = chosen.uncompressedSize;
      attachment.mimeType = chosen.mime;
      if (attachment.status !== "ambiguous") {
        attachment.status = "matched";
        attachment.statusReason = chosen.signatureVerified
          ? "Matched by filename and confirmed with the file signature"
          : "Matched by filename; the file header could not be read, so the type comes from the extension only";
        matched += 1;
      }

      const renderable = chosen.mime ? BROWSER_RENDERABLE[chosen.mime] : undefined;
      const activeContent = chosen.flags.includes("active-content");
      if (activeContent || renderable === "none" || (chosen.category && renderable === undefined && chosen.mime === undefined)) {
        if (attachment.status === "matched") {
          matched -= 1;
          unsupported += 1;
        }
        attachment.status = "unsupported";
        attachment.statusReason = activeContent
          ? "Active content (SVG/HTML/script) is never rendered; it can still be downloaded unchanged"
          : `${chosen.mime ?? (chosen.extension || "this")} content has no browser-native renderer in this browser; the original file can still be downloaded unchanged`;
      }

      used.add(chosen.id);
    }

    // Keep the message type in sync with the first attachment.
    if (message.attachments.length > 0 && !message.isSystemEvent) {
      const first = message.attachments[0];
      if (first.status === "matched" || first.status === "ambiguous" || first.status === "unsupported") {
        message.type = typeForCategory(first.category, first.mimeType);
      }
    }
  }

  const unreferenced = usable.filter((e) => !used.has(e.id));

  return { matched, missing, ambiguous, unsupported, unreferenced, diagnostics };
}

export function attachmentCounts(messages: ChatMessage[]): {
  matched: number;
  missing: number;
  ambiguous: number;
  unsupported: number;
} {
  let matched = 0;
  let missing = 0;
  let ambiguous = 0;
  let unsupported = 0;
  for (const m of messages) {
    for (const a of m.attachments) {
      if (a.status === "matched") matched += 1;
      else if (a.status === "missing") missing += 1;
      else if (a.status === "ambiguous") ambiguous += 1;
      else unsupported += 1;
    }
  }
  return { matched, missing, ambiguous, unsupported };
}
