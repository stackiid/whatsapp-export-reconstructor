import { archiveUsage, linkFile, manualLink, mediaScope, mediaType, resolveAttachment, updateMediaSummary } from "./associate";
import { withMediaUpdate } from "./parser";
import { formatBytes, safeBasename, extensionOf } from "./archive";
import { categoryFromExtension, detectSignature, isLikelySticker, mimeFromExtension, MIN_SNIFF_BYTES } from "./signatures";
import { buildIndex, type SearchIndex } from "./search";
import type { ArchiveEntry, ArchiveInventory, ChatAttachment, ChatDocument } from "./types";

export type LinkChoice = { file: File } | { entryId: string } | { undo: true } | { failed: string };

let nextId = 0;
async function inspectAddedFile(
  file: File,
  inventory: ArchiveInventory,
  entries: Map<string, ArchiveEntry>,
  previousId?: string,
) {
  const limits = inventory.limitsApplied;
  const name = safeBasename(file.name),
    extension = extensionOf(name);
  const guessed = categoryFromExtension(extension, name);
  if (!guessed || !file.size) throw new Error("Choose a nonempty photo, video, audio file or document.");
  let bytes = inventory.totalUncompressedBytes + file.size,
    count = inventory.entries.length + 1;
  for (const e of entries.values()) {
    if (e.archiveId === inventory.archiveId && e.id.startsWith("extra-") && e.id !== previousId) {
      bytes += e.uncompressedSize ?? 0;
      count++;
    }
  }
  if (file.size > limits.maxEntryUncompressedBytes)
    throw new Error(`This file exceeds the ${formatBytes(limits.maxEntryUncompressedBytes)} limit.`);
  if (bytes > limits.maxTotalUncompressedBytes || count > limits.maxEntries)
    throw new Error("This file would exceed the combined import limits.");
  const sig = detectSignature(new Uint8Array(await file.slice(0, MIN_SNIFF_BYTES).arrayBuffer()));
  if (sig.activeContent || (sig.isArchive && guessed !== "document"))
    throw new Error("Choose a media file or document without active content.");
  const mime = sig.mime ?? mimeFromExtension(extension);
  const category = isLikelySticker(name, mime) ? "sticker" : (sig.category ?? guessed);
  return {
    id: `extra-${++nextId}`,
    archiveId: inventory.archiveId,
    name,
    path: name,
    extension,
    depth: 0,
    containerPath: "",
    kind: "media",
    signatureVerified: Boolean(sig.mime),
    category,
    mime,
    uncompressedSize: file.size,
    compressedSize: file.size,
    flags: [],
  } satisfies ArchiveEntry;
}

export async function changeLink(
  doc: ChatDocument,
  inventory: ArchiveInventory,
  entries: Map<string, ArchiveEntry>,
  attachmentId: string,
  choice: LinkChoice,
  index: SearchIndex,
) {
  const seq = Number(attachmentId.split("-")[1]);
  const m = doc.messages[seq];
  const previous = m?.attachments.find((a) => a.id === attachmentId);
  if (!previous || inventory.archiveId !== doc.sourceArchiveId) throw new Error("This reference is no longer open.");
  const scope = mediaScope(doc, inventory);
  let updated: ChatAttachment;
  let added: ArchiveEntry | undefined;
  if ("failed" in choice) {
    if (previous.entryId !== choice.failed || previous.status !== "matched") return;
    updated = {
      ...previous,
      status: "unsupported",
      preview: "unsupported",
      statusReason: "This browser could not decode the file. Download the original instead.",
    };
  } else if ("undo" in choice) {
    if (!manualLink(previous)) return;
    updated = resolveAttachment(previous, scope);
  } else if ("file" in choice) {
    added = await inspectAddedFile(choice.file, inventory, entries, previous.entryId);
    updated = linkFile(previous, added, "external");
  } else {
    const selected = scope.entries.find((e) => e.id === choice.entryId);
    if (!selected) throw new Error("Choose a file from this transcript’s own export.");
    updated = linkFile(previous, selected, "manual");
  }
  if (manualLink(updated)) updated.referenceMessageType = previous.referenceMessageType ?? m.type;
  const attachments = m.attachments.map((a) => (a === previous ? updated : a));
  const messages = doc.messages.slice();
  const type =
    m.isSystemEvent || previous !== m.attachments[0]
      ? m.type
      : "undo" in choice
        ? (previous.referenceMessageType ?? m.type)
        : mediaType(updated, m.type);
  messages[seq] = { ...m, attachments, type };
  const next = withMediaUpdate(doc, messages);
  updateMediaSummary(next, inventory);
  const replacement = buildIndex([messages[seq]]).entries[0];
  const search = { ...index, entries: index.entries.slice(), byId: new Map(index.byId) };
  search.entries[seq] = replacement;
  search.byId.set(m.id, replacement);
  const removedId = previous.linkMethod === "external" && updated.entryId !== previous.entryId ? previous.entryId : undefined;
  return { next, added, removedId, search };
}

export function diagnosticsText(docs: ChatDocument[], inventory: ArchiveInventory) {
  const owned = docs.filter((d) => d.sourceArchiveId === inventory.archiveId);
  const usage = archiveUsage(inventory, owned);
  const totals = { references: 0, linked: 0, omitted: 0, missing: 0, ambiguous: 0, unavailable: 0, choices: 0 };
  for (const { importSummary: s } of owned) {
    totals.linked += s.attachmentsLinked;
    totals.omitted += s.attachmentsOmitted;
    totals.missing += s.attachmentsMissing;
    totals.ambiguous += s.attachmentsAmbiguous;
    totals.unavailable += s.attachmentsUnsupported;
    totals.choices += s.attachmentsManual;
  }
  totals.references = totals.linked + totals.omitted + totals.missing + totals.ambiguous;
  return [
    "WhatsApp Export Reconstructor · Media counts",
    `Conversations · ${owned.length}`,
    `References · ${totals.references}`,
    `Linked references · ${totals.linked}`,
    `Linked with no preview · ${totals.unavailable}`,
    `Linked by user · ${totals.choices}`,
    `Omitted by export · ${totals.omitted}`,
    `Named but missing · ${totals.missing}`,
    `Ambiguous references · ${totals.ambiguous}`,
    `Distinct source files in use · ${usage.used}`,
    `Pending candidate files · ${usage.candidates.length}`,
    `Unused source files · ${usage.unreferenced.length}`,
  ].join("\n");
}
