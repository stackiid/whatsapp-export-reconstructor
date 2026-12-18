import { finish, type Steps } from "./importWork";
import { BROWSER_RENDERABLE } from "./signatures";
import type { ArchiveEntry, ArchiveInventory, ChatAttachment, ChatDocument, ChatMessage, MessageType } from "./types";

const pathKey = (v: string) => v.replace(/\\/g, "/").replace(/^\.\//, "").normalize("NFC");
const folder = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
const inside = (entry: ArchiveEntry) =>
  pathKey(entry.containerPath ? entry.path.slice(entry.containerPath.length + 2) : entry.path);
const safe = (e: ArchiveEntry) =>
  !e.flags.some((f) => ["path-traversal", "not-extracted", "oversized-entry", "suspicious-ratio", "unreadable"].includes(f));

interface Scope {
  entries: ArchiveEntry[];
  byPath: Map<string, ArchiveEntry[]>;
  byName: Map<string, ArchiveEntry[]>;
}
const empty = (): Scope => ({ entries: [], byPath: new Map(), byName: new Map() });
function add(map: Map<string, ArchiveEntry[]>, key: string, entry: ArchiveEntry) {
  const list = map.get(key);
  if (list) list.push(entry);
  else map.set(key, [entry]);
}

/** One index per inventory. Each nested ZIP is a hard boundary. When different
 * transcript folders coexist, files belong to their nearest transcript folder. */
function buildMediaIndex(inventory: ArchiveInventory) {
  const roots = new Map<string, Set<string>>();
  const text = new Map<string, ArchiveEntry>();
  const scopes = new Map<string, Scope>();
  const eligible: ArchiveEntry[] = [];
  const belongs = (e: ArchiveEntry) => e.archiveId === inventory.archiveId && safe(e);
  const accepted = inventory.transcriptPaths && new Set(inventory.transcriptPaths);
  for (const entry of inventory.textEntries) {
    if (!belongs(entry) || (accepted && !accepted.has(entry.path))) continue;
    text.set(entry.path, entry);
    const set = roots.get(entry.containerPath) ?? new Set<string>();
    set.add(folder(inside(entry)));
    roots.set(entry.containerPath, set);
  }
  function getScope(container: string, dir: string) {
    const dirs = roots.get(container);
    let owner = "";
    if (dirs && dirs.size > 1) {
      let cursor = dir;
      while (cursor && !dirs.has(cursor)) cursor = folder(cursor.slice(0, -1));
      owner = cursor;
    }
    const k = JSON.stringify([container, owner]);
    let scope = scopes.get(k);
    if (!scope) {
      scope = empty();
      scopes.set(k, scope);
    }
    return scope;
  }
  for (const entry of inventory.mediaEntries) {
    if (!belongs(entry)) continue;
    eligible.push(entry);
    const path = inside(entry);
    const scope = getScope(entry.containerPath, folder(path));
    scope.entries.push(entry);
    add(scope.byName, pathKey(entry.name), entry);
    add(scope.byPath, path, entry);
  }
  function scopeFor(doc: ChatDocument) {
    const transcript = text.get(doc.importSummary.sourceFilePath);
    const container = transcript?.containerPath ?? "";
    const directory = transcript ? folder(inside(transcript)) : "";
    if (
      (doc.sourceArchiveId && doc.sourceArchiveId !== inventory.archiveId) ||
      (!transcript && (accepted || doc.importSummary.sourceFilePath.includes("//")))
    )
      return { ...empty(), directory };
    return { ...getScope(container, directory), directory };
  }
  return { scopeFor, eligible };
}

const indexes = new WeakMap<ArchiveInventory, ReturnType<typeof buildMediaIndex>>();
function indexFor(inventory: ArchiveInventory) {
  let index = indexes.get(inventory);
  if (!index) {
    index = buildMediaIndex(inventory);
    indexes.set(inventory, index);
  }
  return index;
}
export function mediaScope(doc: ChatDocument, inventory: ArchiveInventory) {
  return indexFor(inventory).scopeFor(doc);
}

export const manualLink = (a: ChatAttachment) => a.linkMethod === "manual" || a.linkMethod === "external";
export function linkLabel(a: ChatAttachment) {
  return a.linkMethod === "manual" ? "Linked by you" : a.linkMethod === "external" ? "File added by you" : "";
}

export function mediaType(a: ChatAttachment, fallback: MessageType): MessageType {
  if (!a.entryId && a.source === "omitted-marker") return fallback;
  if (a.mimeType === "image/gif") return "gif";
  return a.category === "other" ? "unknown" : a.category;
}

export function linkFile(
  a: ChatAttachment,
  file: ArchiveEntry,
  method: NonNullable<ChatAttachment["linkMethod"]>,
): ChatAttachment {
  const origin =
    method === "external"
      ? "File added by you from this device."
      : method === "manual"
        ? "Linked by you after reviewing files."
        : method === "path"
          ? "Exact path in this export."
          : "Only file with this name in this export.";
  const type = file.mime && BROWSER_RENDERABLE[file.mime];
  const unavailable = file.flags.includes("active-content") || !type || type === "none";
  const reason = file.flags.includes("active-content")
    ? "Active content is never displayed."
    : unavailable
      ? "No inline preview for this format. Download the original file."
      : file.signatureVerified
        ? "Type identified from the file header."
        : "Type inferred from the extension.";
  return {
    ...a,
    referenceCategory: a.referenceCategory ?? a.category,
    category: file.category ?? a.category,
    entryId: file.id,
    linkedFilename: file.name,
    originalPath: file.path,
    size: file.uncompressedSize,
    mimeType: file.mime,
    candidateEntryIds: undefined,
    linkMethod: method,
    status: unavailable ? "unsupported" : "matched",
    preview: unavailable ? "unsupported" : "on-demand",
    statusReason: `${origin} ${reason}`,
  };
}

const candidateIds = new WeakMap<ArchiveEntry[], string[]>();
function idsFor(candidates: ArchiveEntry[]) {
  let ids = candidateIds.get(candidates);
  if (!ids) {
    ids = candidates.map((c) => c.id);
    candidateIds.set(candidates, ids);
  }
  return ids;
}

export function resolveAttachment(a: ChatAttachment, scope: ReturnType<typeof mediaScope>): ChatAttachment {
  const base: ChatAttachment = {
    id: a.id,
    filename: a.filename,
    source: a.source,
    category: a.referenceCategory ?? a.category,
    status: "missing",
    statusReason: "This file is named in the text but absent from this export.",
  };
  if (a.source === "omitted-marker") {
    return { ...base, status: "omitted", statusReason: "The export has no filename for this item." };
  }
  if (!a.filename) return base;
  const ref = pathKey(a.filename);
  const explicit = /[/\\]/.test(a.filename);
  const paths = scope.byPath.get(ref);
  const relative = scope.directory && scope.byPath.get(scope.directory + ref);
  // No suffix or basename fallback for a mismatched explicit path.
  let candidates = scope.byName.get(ref);
  if (explicit) {
    if (ref.startsWith("/") || ref.split("/").includes("..")) return base;
    candidates = paths && relative ? [...new Set([...paths, ...relative])] : paths || relative || undefined;
  }
  if (!candidates?.length) return base;
  if (candidates.length > 1) {
    return {
      ...base,
      status: "ambiguous",
      candidateEntryIds: idsFor(candidates),
      statusReason: `${candidates.length} files share this name. No file was attached.`,
    };
  }
  return linkFile(base, candidates[0], explicit ? "path" : "filename");
}

export function attachmentCounts(messages: ChatMessage[]) {
  const counts = { matched: 0, omitted: 0, missing: 0, ambiguous: 0, unsupported: 0, linked: 0, manual: 0 };
  for (const m of messages)
    for (const a of m.attachments) {
      counts[a.status]++;
      if (a.entryId) counts.linked++;
      if (manualLink(a)) counts.manual++;
    }
  return counts;
}

/** Linked takes precedence over pending. Only archive entries in neither set are unused. */
function classify(entries: ArchiveEntry[], docs: ChatDocument[]) {
  const linked = new Set<string>(),
    pending = new Set<string>();
  const seen = new Set<string[]>();
  for (const doc of docs)
    for (const m of doc.messages)
      for (const a of m.attachments) {
        if (a.entryId) linked.add(a.entryId);
        const ids = a.candidateEntryIds;
        if (a.status === "ambiguous" && ids && !seen.has(ids)) {
          seen.add(ids);
          for (const id of ids) pending.add(id);
        }
      }
  const unreferenced: ArchiveEntry[] = [],
    candidates: ArchiveEntry[] = [];
  let used = 0;
  for (const file of entries) {
    if (linked.has(file.id)) used++;
    else if (pending.has(file.id)) candidates.push(file);
    else unreferenced.push(file);
  }
  return { used, unreferenced, candidates };
}

export function archiveUsage(inventory: ArchiveInventory, docs: ChatDocument[]) {
  return classify(
    indexFor(inventory).eligible,
    docs.filter((d) => d.sourceArchiveId === inventory.archiveId),
  );
}

export function updateMediaSummary(doc: ChatDocument, inventory: ArchiveInventory) {
  const counts = attachmentCounts(doc.messages);
  const use = classify(mediaScope(doc, inventory).entries, [doc]);
  Object.assign(doc.importSummary, {
    attachmentsLinked: counts.linked,
    attachmentsMatched: counts.matched,
    attachmentsOmitted: counts.omitted,
    attachmentsMissing: counts.missing,
    attachmentsUnsupported: counts.unsupported,
    attachmentsManual: counts.manual,
    attachmentsAmbiguous: counts.ambiguous,
    unreferencedMediaCount: use.unreferenced.length,
    pendingCandidateCount: use.candidates.length,
  });
  return { ...counts, ...use };
}

export type AssociationResult = ReturnType<typeof updateMediaSummary> & { diagnostics: string[] };
export function associateMedia(doc: ChatDocument, inventory: ArchiveInventory): AssociationResult {
  return finish(associateMediaSteps(doc, inventory));
}
export function* associateMediaSteps(doc: ChatDocument, inventory: ArchiveInventory): Steps<AssociationResult> {
  const scope = mediaScope(doc, inventory);
  const diagnostics: string[] = [];
  for (const [i, message] of doc.messages.entries()) {
    if (i % 64 === 0) yield;
    for (const [j, ref] of message.attachments.entries()) {
      const a = resolveAttachment(ref, scope);
      if (a.entryId && a.category !== ref.category)
        diagnostics.push(`Record ${i + 1} uses the category identified by the linked file.`);
      if (!j && !message.isSystemEvent) message.type = mediaType(a, message.type);
      // Preserve object identity for callers that retained a reference before matching.
      for (const key of Object.keys(ref) as (keyof ChatAttachment)[]) {
        if (!(key in a)) delete ref[key];
      }
      Object.assign(ref, a);
    }
  }
  return { ...updateMediaSummary(doc, inventory), diagnostics };
}
