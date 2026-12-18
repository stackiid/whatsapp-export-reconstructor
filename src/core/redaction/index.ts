/**
 * Local redaction.
 *
 * Contract:
 *  - The user chooses every rule. Nothing is flagged as sensitive automatically.
 *  - The in-memory source document is never mutated; a redacted COPY is produced.
 *  - Redaction is irreversible in the output: replacements are fixed labels or
 *    sequence numbers, and no mapping from original to replacement is kept in any
 *    output. Hash-derived internal ids (which embed a hash of the original text)
 *    are replaced by sequence-based ids so they cannot be used to confirm guesses.
 *  - Every string field of the document is scrubbed unless it is on the
 *    structural allow-list below, so a field added later is covered by default.
 *  - `scanForLeaks` re-reads the generated output and reports any protected value
 *    that survived. Callers must refuse to hand out a file that fails the scan.
 */

import type { ChatAttachment, ChatDocument, ChatMessage } from "../types";
import { normalizeForKey } from "../decoding";
import { foldWithMap } from "../search";
import { findEmails, findPhones, isBoundary, nameParts, needsBoundary, type Range } from "./detect";

export interface RedactionRules {
  /** Participants (by id) whose display names are replaced with "Participant N" everywhere. */
  participantIds: string[];
  /** Also replace each name part (first name, surname) of those participants. */
  includeNameParts: boolean;
  phoneNumbers: boolean;
  emailAddresses: boolean;
  /** Message ids whose body text and attachments are removed. */
  messageIds: string[];
  /** Messages inside this inclusive wall-clock range lose their body text and attachments. */
  dateRange?: { fromMs?: number; toMs?: number };
  /** Attachment ids removed from the output (name, path and bytes). */
  attachmentIds: string[];
  /** Replace the source file name and path in provenance fields. */
  sourceFileNames: boolean;
  customPhrases?: string[];
  hideAttachmentNames?: boolean;
}

export const EMPTY_RULES: RedactionRules = {
  participantIds: [],
  includeNameParts: true,
  phoneNumbers: false,
  emailAddresses: false,
  messageIds: [],
  attachmentIds: [],
  sourceFileNames: false,
};

export function rulesActive(r: RedactionRules): boolean {
  return (
    r.participantIds.length > 0 ||
    r.phoneNumbers ||
    r.emailAddresses ||
    r.messageIds.length > 0 ||
    r.attachmentIds.length > 0 ||
    r.sourceFileNames ||
    r.hideAttachmentNames ||
    r.customPhrases?.some((s) => s.trim()) === true ||
    Boolean(r.dateRange && (r.dateRange.fromMs !== undefined || r.dateRange.toMs !== undefined))
  );
}

export interface RedactionSummary {
  participantsRedacted: number;
  nameReplacements: number;
  phoneReplacements: number;
  emailReplacements: number;
  bodiesRemoved: number;
  attachmentsRemoved: number;
  sourceFieldsReplaced: boolean;
  idsReplaced: boolean;
}

/** Values the leak scan must not find in any output. Held in memory only; never written to a file. */
export interface ProtectedStrings {
  names: string[];
  phones: string[];
  emails: string[];
  literals: string[];
}

export interface RedactionResult {
  doc: ChatDocument;
  messageIdMap: Map<string, string>;
  participantIdMap: Map<string, string>;
  summary: RedactionSummary;
  protectedStrings: ProtectedStrings;
}

export const REDACTED_BODY = "[text removed by redaction]";
export const REDACTED_ATTACHMENT = "[attachment removed by redaction]";
export const REDACTED_SOURCE = "[source file name removed by redaction]";
export const REDACTED_PHONE = "[phone number removed]";
export const REDACTED_EMAIL = "[email address removed]";
export const REDACTED_TITLE = "Redacted transcript";

/** String fields that carry structure, not user content. Everything else is scrubbed. */
const STRUCTURAL_KEYS = new Set([
  "type",
  "kind",
  "status",
  "category",
  "linkMethod",
  "preview",
  "referenceCategory",
  "referenceMessageType",
  "source",
  "platform",
  "sourcePlatform",
  "dateOrder",
  "clock",
  "encoding",
  "boundaryPatternId",
  "timestampPrecision",
  "timestampIso",
  "rawTimestamp",
  "parsedAt",
  "dateConvention",
  "firstTimestampIso",
  "lastTimestampIso",
  "platformConfidence",
  "dateOrderConfidence",
  "mimeType",
  "entryId",
]);

interface Matcher {
  replace(text: string): string;
  counts: { names: number; phones: number; emails: number };
}

function buildMatcher(
  rules: RedactionRules,
  labelFor: (displayName: string) => string | undefined,
  names: { needle: string; label: string; literal?: boolean }[],
): Matcher {
  const counts = { names: 0, phones: 0, emails: 0 };
  // Longest first so "Alice Nakamura" wins over "Alice".
  const folded = names
    .map((n) => ({ ...n, folded: normalizeForKey(n.needle) }))
    .filter((n) => n.folded.length > 0)
    .sort((a, b) => b.folded.length - a.folded.length);
  void labelFor;

  return {
    counts,
    replace(text: string): string {
      if (!text) return text;
      const found: { start: number; end: number; label: string; kind: "name" | "phone" | "email" | "literal" }[] = [];
      // Cheap pre-check: pure-ASCII text that contains none of the needles cannot match, so the position map is skipped.
      const ascii = /^\p{ASCII}*$/u.test(text);
      const lower = ascii ? text.toLowerCase() : "";
      const live = ascii ? folded.filter((n) => lower.includes(n.folded)) : folded;
      if (live.length > 0) {
        const map = foldWithMap(text);
        for (const n of live) {
          const boundary = !n.literal && needsBoundary(n.needle);
          let from = 0;
          while (from < map.folded.length) {
            const idx = map.folded.indexOf(n.folded, from);
            if (idx < 0) break;
            const start = map.starts[idx];
            const end = map.ends[idx + n.folded.length - 1];
            from = idx + Math.max(1, n.folded.length);
            if (boundary && !isBoundary(text, start, end)) continue;
            found.push({ start, end, label: n.label, kind: n.literal ? "literal" : "name" });
          }
        }
      }
      if (rules.emailAddresses)
        for (const [s, e] of findEmails(text)) found.push({ start: s, end: e, label: REDACTED_EMAIL, kind: "email" });
      if (rules.phoneNumbers)
        for (const [s, e] of findPhones(text)) found.push({ start: s, end: e, label: REDACTED_PHONE, kind: "phone" });
      if (found.length === 0) return text;

      // Merge overlapping removals so a name inside an email cannot leave its domain behind.
      found.sort((a, b) => a.start - b.start || b.end - a.end);
      let out = "";
      let cursor = 0;
      for (const f of found) {
        if (f.start < cursor) {
          cursor = Math.max(cursor, f.end);
          continue;
        }
        out += text.slice(cursor, f.start) + f.label;
        cursor = f.end;
        if (f.kind === "name") counts.names += 1;
        else if (f.kind === "phone") counts.phones += 1;
        else if (f.kind === "email") counts.emails += 1;
      }
      return out + text.slice(cursor);
    },
  };
}

/** Collects the strings the leak scan must look for, from the ORIGINAL document. */
function collectProtected(
  doc: ChatDocument,
  rules: RedactionRules,
  names: { needle: string }[],
  removedBodies: string[],
  removedFiles: string[],
): ProtectedStrings {
  const phones = new Set<string>();
  const emails = new Set<string>();
  if (rules.phoneNumbers || rules.emailAddresses) {
    const texts: string[] = [doc.title, doc.importSummary.sourceFileName];
    for (const m of doc.messages) {
      texts.push(m.body, m.senderName ?? "", m.systemActor ?? "");
      for (const a of m.attachments) texts.push(a.filename ?? "", a.linkedFilename ?? "", a.originalPath ?? "");
    }
    for (const p of doc.participants) texts.push(p.displayName, p.sourceName);
    for (const t of texts) {
      if (!t) continue;
      if (rules.phoneNumbers) for (const [s, e] of findPhones(t)) phones.add(t.slice(s, e));
      if (rules.emailAddresses) for (const [s, e] of findEmails(t)) emails.add(t.slice(s, e));
    }
  }
  const literals = new Set<string>((rules.customPhrases ?? []).map((p) => p.trim()).filter(Boolean));
  for (const b of removedBodies) if (normalizeForKey(b).trim().length >= 4) literals.add(b);
  for (const f of removedFiles) if (f && normalizeForKey(f).trim().length >= 3) literals.add(f);
  if (rules.sourceFileNames) {
    for (const v of [doc.importSummary.sourceFileName, doc.importSummary.sourceFilePath])
      if (v && normalizeForKey(v).length >= 3) literals.add(v);
  }
  return {
    names: [...new Set(names.map((n) => n.needle))],
    phones: [...phones],
    emails: [...emails],
    literals: [...literals],
  };
}

function inDateRange(m: ChatMessage, range: RedactionRules["dateRange"]): boolean {
  if (!range || m.timestampMs === undefined) return false;
  if (range.fromMs !== undefined && m.timestampMs < range.fromMs) return false;
  if (range.toMs !== undefined && m.timestampMs > range.toMs) return false;
  return range.fromMs !== undefined || range.toMs !== undefined;
}

function scrubDeep<T>(value: T, key: string | undefined, matcher: Matcher): T {
  if (typeof value === "string") {
    if (key && STRUCTURAL_KEYS.has(key)) return value;
    return matcher.replace(value) as unknown as T;
  }
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, key, matcher)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = scrubDeep(v, k, matcher);
    return out as T;
  }
  return value;
}

/** Produces a redacted copy of the whole document. `doc` is not modified. */
export function redactDocument(doc: ChatDocument, rules: RedactionRules): RedactionResult {
  const selectedParticipants = doc.participants.filter((p) => rules.participantIds.includes(p.id));
  const participantLabel = new Map<string, string>();
  doc.participants.forEach((p, i) => {
    if (rules.participantIds.includes(p.id)) participantLabel.set(p.id, `Participant ${i + 1}`);
  });

  const nameNeedles: { needle: string; label: string }[] = [];
  for (const p of selectedParticipants) {
    const label = participantLabel.get(p.id)!;
    const variants = new Set<string>([p.displayName, p.sourceName]);
    if (rules.includeNameParts)
      for (const part of [...nameParts(p.displayName), ...nameParts(p.sourceName)]) variants.add(part);
    for (const v of variants) if (v && v.trim()) nameNeedles.push({ needle: v.trim(), label });
  }

  const extra = (rules.customPhrases ?? []).map((needle) => ({
    needle: needle.trim(),
    label: "[phrase removed]",
    literal: true,
  }));
  if (rules.sourceFileNames) {
    for (const needle of [doc.importSummary.sourceFileName, doc.importSummary.sourceFilePath]) {
      if (needle) extra.push({ needle, label: REDACTED_SOURCE, literal: true });
    }
  }
  const matcher = buildMatcher(rules, () => undefined, [...extra, ...nameNeedles]);
  const removedMessageIds = new Set(rules.messageIds);
  const removedAttachmentIds = new Set(rules.attachmentIds);
  const removedBodies: string[] = [];
  const removedFiles: string[] = [];
  let bodiesRemoved = 0;
  let attachmentsRemoved = 0;

  // Participants -> sequence ids. Replacement labels are by position, so no hash of a name survives.
  const participantIdMap = new Map<string, string>();
  doc.participants.forEach((p, i) => participantIdMap.set(p.id, `p-r${i + 1}`));
  const messageIdMap = new Map<string, string>();
  doc.messages.forEach((m) => messageIdMap.set(m.id, `m-r${m.sequence + 1}`));

  const messages: ChatMessage[] = doc.messages.map((m) => {
    const mi = m.sequence;
    const wipe = removedMessageIds.has(m.id) || inDateRange(m, rules.dateRange);
    const isSelectedSender = m.senderId !== undefined && participantLabel.has(m.senderId);

    const attachments: ChatAttachment[] = m.attachments.map((a, ai) => {
      const remove = wipe || removedAttachmentIds.has(a.id);
      const id = `a-r${mi + 1}-${ai + 1}`;
      if (remove) {
        attachmentsRemoved += 1;
        if (a.filename) removedFiles.push(a.filename);
        if (a.linkedFilename) removedFiles.push(a.linkedFilename);
        if (a.originalPath) removedFiles.push(a.originalPath);
        return {
          id,
          filename: REDACTED_ATTACHMENT,
          category: a.category,
          status: "unsupported",
          statusReason: "Removed by redaction",
          source: a.source,
          redacted: true,
        };
      }
      const clean = scrubDeep({ ...a, id, entryId: a.entryId, candidateEntryIds: undefined }, undefined, matcher);
      if (rules.hideAttachmentNames) {
        for (const name of [a.filename, a.linkedFilename, a.originalPath]) if (name) removedFiles.push(name);
        return {
          ...clean,
          filename: "File " + (mi + 1) + "-" + (ai + 1),
          linkedFilename: undefined,
          originalPath: undefined,
          statusReason: clean.status,
        };
      }
      return clean;
    });

    let body = m.body;
    if (wipe && m.body) {
      removedBodies.push(m.body);
      bodiesRemoved += 1;
      body = REDACTED_BODY;
    } else {
      body = matcher.replace(m.body);
      if (rules.hideAttachmentNames)
        for (const a of m.attachments)
          for (const file of [a.originalPath, a.linkedFilename, a.filename]) {
            if (file) body = body.split(file).join("[file name removed]");
          }
    }

    const senderName =
      m.senderName === undefined
        ? undefined
        : isSelectedSender
          ? participantLabel.get(m.senderId!)
          : matcher.replace(m.senderName);
    return {
      ...scrubDeep(
        { ...m, body: "", attachments: [] as ChatAttachment[], senderName: undefined as string | undefined },
        undefined,
        matcher,
      ),
      id: messageIdMap.get(m.id)!,
      senderId: m.senderId === undefined ? undefined : (participantIdMap.get(m.senderId) ?? "p-r0"),
      senderName,
      systemActor: m.systemActor === undefined ? undefined : matcher.replace(m.systemActor),
      body,
      attachments,
      // Diagnostics can quote source text, so they are scrubbed and, for wiped messages, dropped.
      diagnostics: wipe || rules.hideAttachmentNames ? [] : m.diagnostics.map((d) => matcher.replace(d)),
    };
  });

  const participants = doc.participants.map((p) => {
    const label = participantLabel.get(p.id);
    const shown = label ?? matcher.replace(p.displayName);
    return {
      ...p,
      id: participantIdMap.get(p.id)!,
      displayName: shown,
      sourceName: label ?? matcher.replace(p.sourceName),
    };
  });

  const anyNameRedaction = rules.participantIds.length > 0;
  const rest = scrubDeep(
    {
      detection: doc.detection,
      importSummary: doc.importSummary,
    },
    undefined,
    matcher,
  );
  const importSummary = {
    ...rest.importSummary,
    diagnostics: rules.hideAttachmentNames ? [] : rest.importSummary.diagnostics,
    sourceFileName: rules.sourceFileNames ? REDACTED_SOURCE : rest.importSummary.sourceFileName,
    sourceFilePath: rules.sourceFileNames ? REDACTED_SOURCE : rest.importSummary.sourceFilePath,
  };

  const redacted: ChatDocument = {
    ...doc,
    id: "c-redacted",
    title: anyNameRedaction || rules.sourceFileNames ? REDACTED_TITLE : matcher.replace(doc.title),
    participants,
    messages,
    detection: rest.detection,
    importSummary,
  };

  return {
    doc: redacted,
    messageIdMap,
    participantIdMap,
    summary: {
      participantsRedacted: selectedParticipants.length,
      nameReplacements: matcher.counts.names,
      phoneReplacements: matcher.counts.phones,
      emailReplacements: matcher.counts.emails,
      bodiesRemoved,
      attachmentsRemoved,
      sourceFieldsReplaced: rules.sourceFileNames,
      idsReplaced: true,
    },
    protectedStrings: collectProtected(doc, rules, nameNeedles, removedBodies, removedFiles),
  };
}

/* ------------------------------------------------------------------ preview */

export interface PreviewItem {
  sequence: number;
  before: { sender?: string; body: string; attachments: string[] };
  after: { sender?: string; body: string; attachments: string[] };
}

export interface RedactionPreview {
  summary: RedactionSummary;
  items: PreviewItem[];
  /** Number of records whose visible content changes. */
  changedRecords: number;
}

export function previewRedaction(doc: ChatDocument, rules: RedactionRules, limit = 40): RedactionPreview {
  const result = redactDocument(doc, rules);
  const items: PreviewItem[] = [];
  let changed = 0;
  doc.messages.forEach((m, i) => {
    const r = result.doc.messages[i];
    const beforeFiles = m.attachments.map((a) => a.filename);
    const afterFiles = r.attachments.map((a) => a.filename);
    const differs =
      m.body !== r.body ||
      m.senderName !== r.senderName ||
      (m.systemActor ?? "") !== (r.systemActor ?? "") ||
      beforeFiles.join("|") !== afterFiles.join("|");
    if (!differs) return;
    changed += 1;
    if (items.length < limit) {
      items.push({
        sequence: m.sequence + 1,
        before: { sender: m.senderName, body: m.body, attachments: beforeFiles },
        after: { sender: r.senderName, body: r.body, attachments: afterFiles },
      });
    }
  });
  return { summary: result.summary, items, changedRecords: changed };
}

/* ---------------------------------------------------------------- leak scan */

export interface OutputText {
  name: string;
  text: string;
}

export interface LeakFinding {
  file: string;
  kind: "name" | "phone" | "email" | "literal" | "removed-text" | "file-name";
  count: number;
}

function digitsPattern(raw: string): RegExp | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return new RegExp(`${[...digits].join("[\\s()\\-]*")}`, "g");
}

function countOccurrences(haystack: string, needle: string, boundary: boolean): number {
  if (!needle) return 0;
  let n = 0;
  let from = 0;
  for (let guard = 0; guard < 100000; guard += 1) {
    const i = haystack.indexOf(needle, from);
    if (i < 0) break;
    from = i + Math.max(1, needle.length);
    if (boundary && !isBoundary(haystack, i, i + needle.length)) continue;
    n += 1;
  }
  return n;
}

/**
 * Looks for protected values in generated output. File NAMES are scanned as well as
 * contents. Findings carry only the file, the kind and a count, never the value.
 */
export function scanForLeaks(files: OutputText[], protectedStrings: ProtectedStrings): LeakFinding[] {
  const findings: LeakFinding[] = [];
  const names = protectedStrings.names
    .map((n) => ({ raw: n, folded: normalizeForKey(n), boundary: needsBoundary(n) }))
    .filter((n) => n.folded.length > 0);
  const emails = protectedStrings.emails.map((e) => normalizeForKey(e));
  const literals = protectedStrings.literals.map((l) => normalizeForKey(l).trim()).filter((l) => l.length > 0);
  const phoneRes = protectedStrings.phones.map(digitsPattern).filter((r): r is RegExp => r !== null);

  for (const file of files) {
    for (const [label, text] of [
      ["name", file.name],
      ["content", file.text],
    ] as const) {
      // Compare decoded text as well as the serialized representation, including attributes.
      let decoded = text;
      if (label === "content" && /\.(html|svg)$/i.test(file.name)) {
        decoded = text
          .replace(/data:[^"\s]*?;base64,[A-Za-z0-9+/=]+/g, "")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
      } else if (label === "content" && /\.json$/i.test(file.name)) {
        try {
          const fields: string[] = [];
          JSON.parse(text, (_key, value) => {
            if (typeof value === "string") fields.push(value);
            return value;
          });
          decoded = fields.join("\n");
        } catch {
          /* Scan raw output below. */
        }
      } else if (label === "content" && /\.csv$/i.test(file.name)) decoded = text.replace(/""/g, '"');
      const folded = normalizeForKey(decoded === text ? text : text + "\n" + decoded);
      const nameCount = names.reduce((n, p) => n + countOccurrences(folded, p.folded, p.boundary), 0);
      if (nameCount > 0)
        findings.push({ file: file.name, kind: label === "name" ? "file-name" : "name", count: nameCount });
      const emailCount = emails.reduce((n, e) => n + countOccurrences(folded, e, false), 0);
      if (emailCount > 0) findings.push({ file: file.name, kind: "email", count: emailCount });
      let phoneCount = 0;
      for (const re of phoneRes) phoneCount += (text.match(re) ?? []).length;
      if (phoneCount > 0) findings.push({ file: file.name, kind: "phone", count: phoneCount });
      const literalCount = literals.reduce((n, l) => n + countOccurrences(folded, l, false), 0);
      if (literalCount > 0)
        findings.push({ file: file.name, kind: label === "name" ? "file-name" : "removed-text", count: literalCount });
    }
  }
  return findings;
}

/** Maps selection options from original ids to the redacted document's ids. */
export function remapSelection<T extends { messageIds?: string[]; participantIds?: string[] }>(
  selection: T,
  result: Pick<RedactionResult, "messageIdMap" | "participantIdMap">,
): T {
  return {
    ...selection,
    ...(selection.messageIds
      ? {
          messageIds: selection.messageIds
            .map((id) => result.messageIdMap.get(id))
            .filter((id): id is string => Boolean(id)),
        }
      : {}),
    ...(selection.participantIds
      ? {
          participantIds: selection.participantIds
            .map((id) => result.participantIdMap.get(id))
            .filter((id): id is string => Boolean(id)),
        }
      : {}),
  };
}

export type { Range };
