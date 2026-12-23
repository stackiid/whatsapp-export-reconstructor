import { finish, type Steps } from "./importWork";
/**
 * Conversation reconstruction: staged parser (tokenize -> boundaries ->
 * continuations -> timestamps -> senders -> system events -> attachments ->
 * normalization -> validation).
 *
 * Guarantees:
 *  - source order is preserved (records are never re-sorted by timestamp)
 *  - original timestamp strings are kept verbatim
 *  - multiline bodies keep their line breaks
 *  - unknown content is retained as an unparsed record, never dropped
 *  - ambiguous dates are flagged, never silently reinterpreted
 *  - no metadata is invented (no read receipts, reactions, delivery states)
 */

import { stripDirectionalMarks } from "./decoding";
import { resolveTimestamp } from "./calendar";
export { resolveTimestamp, type ResolvedTimestamp } from "./calendar";
import { detectDateOrder, detectFormat, detectKind, type DetectionInput } from "./detection";
import { couldBeHeader, splitSender, tokenizeLine } from "./tokenizer";
import { isLikelySticker } from "./signatures";
import { stableId } from "./archive";
import {
  SCHEMA_VERSION,
  type AttachmentCategory,
  type ChatAttachment,
  type ChatDocument,
  type ChatMessage,
  type ChatParticipant,
  type ConversationKind,
  type DateOrder,
  type DetectionResult,
  type MessageType,
  type Platform,
} from "./types";

const MEDIA_EXT =
  "jpg|jpeg|png|gif|webp|heic|bmp|mp4|mov|m4v|3gp|webm|opus|ogg|mp3|m4a|aac|wav|amr|pdf|docx?|xlsx?|pptx?|csv|rtf|vcf|txt|zip|epub|apk|sticker";

// Every pattern below is bounded so a hostile or accidental very long line cannot cause quadratic backtracking.
const ATTACHED_RE = /<attached:[ \t]{0,8}([^>\n]{1,255}?)[ \t]{0,8}>/gi;
const NAME_CHARS = String.raw`[\p{L}\p{N}_\-.()\[\]{}+&%$#@!~^/\\ ]`;
const FILE_ATTACHED_RE = new RegExp(
  // Start only at the beginning of a word and allow at most 255 characters, which keeps matching linear in the line length.
  String.raw`(?<![\p{L}\p{N}_\-.()\[\]{}+&%$#@!~^/\\])(${NAME_CHARS}{1,255}?\.(?:${MEDIA_EXT}))[ \t]{0,8}\(file attached\)`,
  "giu",
);
const BARE_FILE_RE = new RegExp(String.raw`^([A-Za-z0-9_\-.()\[\]+/\\ ]{1,160}\.(?:${MEDIA_EXT}))$`, "i");
const OMITTED_RE = /^(<\s*)?(media|image|video|audio|voice note|voice message|sticker|gif|document|contact card|contact|live location|location)\s+omitted(?:\s*>)?\.?(?=$|\s)/i;

interface SystemRule {
  id: string;
  scope: "group" | "message";
  re: RegExp;
  actor?: RegExp;
  label: string;
}

/** Observed WhatsApp system-event phrasings. Each has a stable id for evidence. */
export const SYSTEM_RULES: SystemRule[] = [
  { id: "e2e-notice", scope: "group", re: /^messages and calls are end-to-end encrypted/i, label: "Encryption notice" },
  { id: "e2e-notice-alt", scope: "group", re: /^messages to this group are end-to-end encrypted/i, label: "Encryption notice" },
  { id: "created-group", scope: "group", re: /\bcreated group\b/i, actor: /^(.+?)\s+created group\b/i, label: "Group created" },
  { id: "added-participant", scope: "group", re: /\badded\s+(you|him|her|them|[^:]{1,80})$/i, actor: /^(.+?)\s+added\b/i, label: "Participant added" },
  { id: "joined-link", scope: "group", re: /\bjoined using (this group's|your) invite/i, actor: /^(.+?)\s+joined using\b/i, label: "Participant joined by invite" },
  { id: "left-group", scope: "group", re: /\bleft(\s+the group)?\s*$/i, actor: /^(.+?)\s+left\b/i, label: "Participant left" },
  { id: "removed-participant", scope: "group", re: /\bremoved\s+[^:]{1,80}$/i, actor: /^(.+?)\s+removed\b/i, label: "Participant removed" },
  { id: "changed-subject", scope: "group", re: /\bchanged the subject\b/i, actor: /^(.+?)\s+changed the subject\b/i, label: "Group name changed" },
  { id: "changed-icon", scope: "group", re: /\bchanged (this group's|the group) icon\b/i, actor: /^(.+?)\s+changed\b/i, label: "Group icon changed" },
  { id: "changed-description", scope: "group", re: /\bchanged the (group )?description\b/i, actor: /^(.+?)\s+changed\b/i, label: "Group description changed" },
  { id: "changed-settings", scope: "group", re: /\bchanged the group settings\b/i, actor: /^(.+?)\s+changed\b/i, label: "Group settings changed" },
  { id: "changed-number", scope: "group", re: /\bchanged (their|the) phone number\b/i, actor: /^(.+?)\s+changed\b/i, label: "Phone number changed" },
  { id: "made-admin", scope: "group", re: /\bmade\s+[^:]{1,80}\s+admin\b/i, actor: /^(.+?)\s+made\b/i, label: "Admin changed" },
  { id: "now-admin", scope: "group", re: /^you're now an admin\b/i, label: "Admin changed" },
  { id: "group-closed", scope: "group", re: /\bthis group was closed\b/i, label: "Group closed" },
  { id: "missed-voice-call", scope: "message", re: /^missed voice call\.?$/i, label: "Missed voice call" },
  { id: "missed-video-call", scope: "message", re: /^missed video call\.?$/i, label: "Missed video call" },
  { id: "deleted-message", scope: "message", re: /^(you deleted this message|this message was deleted|this message was deleted by an admin|this message was deleted by admin)\.?$/i, label: "Message deleted" },
  { id: "security-code", scope: "message", re: /\byour security code with\b|\bsecurity code changed\b/i, label: "Security code changed" },
  { id: "muted", scope: "message", re: /^you muted notifications\b/i, label: "Notifications muted" },
  { id: "message-not-delivered", scope: "message", re: /^this message was not (delivered|sent)\b/i, label: "Undelivered message" },
];

const SUSPICIOUS_SENDER_WORDS =
  /\b(created group|changed the|changed this|added|removed|joined|left the|missed voice|missed video|end-to-end encrypted|security code|deleted this message|were added|this group)\b/i;

export interface ExtractedAttachment {
  filename?: string;
  category: AttachmentCategory;
  status: ChatAttachment["status"];
  statusReason: string;
  source: ChatAttachment["source"];
  impliedType?: MessageType;
}

export interface AttachmentExtraction {
  attachments: ExtractedAttachment[];
  body: string;
  markers: string[];
}

export function categoryForFilename(filename: string): AttachmentCategory {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "webp" && isLikelySticker(filename)) return "sticker";
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "bmp"].includes(ext)) return "image";
  if (["mp4", "mov", "m4v", "3gp", "webm"].includes(ext)) return "video";
  if (["opus", "ogg", "mp3", "m4a", "aac", "wav", "amr"].includes(ext)) return "audio";
  if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "rtf", "vcf", "txt", "zip", "epub", "apk"].includes(ext)) return "document";
  return "other";
}

function omittedCategory(word: string): { category: AttachmentCategory; type: MessageType } {
  const w = word.toLowerCase();
  if (w.startsWith("image")) return { category: "image", type: "image" };
  if (w.startsWith("video")) return { category: "video", type: "video" };
  if (w.startsWith("gif")) return { category: "video", type: "gif" };
  if (w.startsWith("audio") || w.startsWith("voice")) return { category: "audio", type: "audio" };
  if (w.startsWith("sticker")) return { category: "sticker", type: "sticker" };
  if (w.startsWith("document")) return { category: "document", type: "document" };
  if (w.startsWith("contact")) return { category: "other", type: "contact" };
  if (w.includes("location")) return { category: "other", type: "location" };
  return { category: "other", type: "unknown" };
}

/** Pulls attachment references out of a message body without guessing files. */
export function extractAttachments(rawBody: string): AttachmentExtraction {
  const markers: string[] = [];
  const attachments: ExtractedAttachment[] = [];
  let body = rawBody;

  body = body.replace(ATTACHED_RE, (_all, name: string) => {
    const filename = stripDirectionalMarks(name).trim();
    markers.push(`<attached: ${filename}>`);
    attachments.push({
      filename,
      category: categoryForFilename(filename),
      status: "missing",
      statusReason: "Referenced by name; matching against archive files happens next",
      source: "explicit",
    });
    return " ";
  });

  body = body.replace(FILE_ATTACHED_RE, (_all, name: string) => {
    const filename = stripDirectionalMarks(name).trim();
    markers.push(`${filename} (file attached)`);
    attachments.push({
      filename,
      category: categoryForFilename(filename),
      status: "missing",
      statusReason: "Referenced by name; matching against archive files happens next",
      source: "explicit",
    });
    return " ";
  });

  if (attachments.length === 0) {
    const trimmed = stripDirectionalMarks(body).trim();
    const omitted = OMITTED_RE.exec(trimmed);
    if (omitted) {
      const word = (omitted[2] ?? "media").replace(/ omitted$/i, "").trim();
      const { category, type } = omittedCategory(word);
      markers.push(omitted[0].trim());
      attachments.push({
        category,
        status: "omitted",
        statusReason: `Export says "${word} omitted": the file is not named, so no archive file can be matched without guessing`,
        source: "omitted-marker",
        impliedType: type,
      });
      body = trimmed.replace(OMITTED_RE, " ");
    } else {
      const bare = BARE_FILE_RE.exec(trimmed);
      if (bare) {
        const filename = bare[1].trim();
        markers.push(filename);
        attachments.push({
          filename,
          category: categoryForFilename(filename),
          status: "missing",
          statusReason: "Body is a bare filename without a '(file attached)' marker; treated as an attachment reference",
          source: "inferred",
          impliedType: undefined,
        });
        body = "";
      }
    }
  }

  if (attachments.length) body = stripDirectionalMarks(body).trim();
  return { attachments, body, markers };
}

export interface ParseOptions {
  sourcePath: string;
  sourceFileName: string;
  containerName?: string;
  siblingNames?: string[];
  mediaPresent?: boolean;
  encoding?: string;
  /** "auto" leaves the decision to detection. */
  platform?: Platform | "auto";
  dateOrder?: DateOrder | "auto";
  detectionOverrideEvidence?: string[];
  partial?: boolean;
}

export interface UnparsedRecord {
  sourceLineStart: number;
  sourceLineEnd: number;
  text: string;
  reason: string;
}

export interface SourceReview {
  lines: string[];
  unparsed: UnparsedRecord[];
  separators: UnparsedRecord[];
  options: ParseOptions;
}

// Original source stays outside serializable documents, exports and redacted copies.
const sources = new WeakMap<ChatDocument, SourceReview>();
export function sourceReview(doc: ChatDocument) { return sources.get(doc); }

/** Only a local link change carries over access to original lines. Export copies never do. */
export function withMediaUpdate(doc: ChatDocument, messages: ChatMessage[]): ChatDocument {
  const next = { ...doc, messages, importSummary: { ...doc.importSummary } };
  const review = sources.get(doc);
  if (review) sources.set(next,review);
  return next;
}

export interface ParseResult {
  review: SourceReview;
  messages: ChatMessage[];
  participants: ChatParticipant[];
  detection: DetectionResult;
  kind: ConversationKind;
  kindEvidence: string[];
  title: string;
  unparsed: UnparsedRecord[];
  diagnostics: string[];
  firstTimestampIso?: string;
  lastTimestampIso?: string;
  stats: {
    lineCount: number;
    messageCount: number;
    systemEventCount: number;
    multilineCount: number;
    attachmentReferenceCount: number;
  };
}

interface RawRecord {
  dateRaw: string;
  timeRaw: string;
  meridiem?: string;
  remainder: string;
  rawTimestamp: string;
  patternId: string;
  lineStart: number;
  continuation: string[];
  hadDirectionalMarks: boolean;
}

export function parseConversation(text: string, options: ParseOptions): ParseResult {
  return finish(parseConversationSteps(text, options));
}

export function* parseConversationSteps(text: string, options: ParseOptions): Steps<ParseResult> {
  const lines = text.split(/\r\n?|\n/);
  const separators: UnparsedRecord[] = [];
  const diagnostics: string[] = [];
  const unparsed: UnparsedRecord[] = [];

  const detectionInput: DetectionInput = {
    text,
    encoding: options.encoding ?? "utf-8",
    fileName: options.sourceFileName,
    siblingNames: options.siblingNames ?? [],
    mediaPresent: options.mediaPresent ?? false,
  };
  // --- Stage 1/2/3: boundaries and continuations -------------------------
  const records: RawRecord[] = [];
  let current: RawRecord | null = null;
  let pendingHeaderless: string[] = [];
  let pendingStart = -1;

  const flushHeaderless = (endLine: number) => {
    if (pendingHeaderless.length === 0) return;
    const joined = pendingHeaderless.join("\n");
    const blank = !joined.trim();
    (blank ? separators : unparsed).push({
      sourceLineStart: pendingStart + 1,
      sourceLineEnd: endLine,
      text: joined,
      reason: blank ? "Blank lines before the first record" : "No timestamp header matched this block",
    });
    pendingHeaderless = [];
    pendingStart = -1;
  };

  for (let i = 0; i < lines.length; i += 1) {
    if (i % 512 === 0) yield;
    const line = lines[i];
    if (!line && i === lines.length - 1 && i > 0) {
      flushHeaderless(i);
      separators.push({ sourceLineStart: i+1, sourceLineEnd: i+1, text: "", reason: "Final line break" });
      continue;
    }
    const token = couldBeHeader(line) ? tokenizeLine(line) : { matched: false as const, text: line, hadDirectionalMarks: false };
    if (token.matched) {
      flushHeaderless(i);
      current = {
        dateRaw: token.dateRaw,
        timeRaw: token.timeRaw,
        meridiem: token.meridiem,
        remainder: token.remainder,
        rawTimestamp: stripDirectionalMarks(line.slice(0, token.remainderOffset)).trim().replace(/^\[|\]$|\s*[-\u2013-\u2014]$/g, "").trim(),
        patternId: token.pattern.id,
        lineStart: i,
        continuation: [],
        hadDirectionalMarks: token.hadDirectionalMarks,
      };
      records.push(current);
    } else if (current && !/^\s*\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}[\s,،]+\d{1,2}:.*(?:\]|\s[-\u2013-\u2014]\s)/.test(line)) {
      current.continuation.push(line);
    } else {
      if (pendingHeaderless.length === 0) pendingStart = i;
      current = null;
      pendingHeaderless.push(line);
    }
  }
  flushHeaderless(lines.length);
  const base = detectFormat(detectionInput, lines);
  // Format sampling is bounded. Date conflicts anywhere in the transcript still count.
  const evidence = detectDateOrder(new Set(records.map(r => r.dateRaw)));
  const originConfirmed = !!options.platform && options.platform !== "auto" && options.platform !== "unknown";
  const platform = options.platform && options.platform !== "auto" ? options.platform : base.platform;
  const confirmed = !!options.dateOrder && options.dateOrder !== "auto" && options.dateOrder !== "unknown";
  const dateOrder = options.dateOrder && options.dateOrder !== "auto" ? options.dateOrder : evidence.dateOrder;
  const detection: DetectionResult = {
    ...base, ...evidence, platform, originConfirmed, dateOrder,
    dateState: confirmed ? "confirmed" : evidence.dateOrderAmbiguous ? "uncertain" : "automatic",
    dateOrderAmbiguous: !confirmed && evidence.dateOrderAmbiguous,
    platformEvidence: [...(originConfirmed ? [`Manually set to ${platform}`] : base.platformEvidence), ...(options.detectionOverrideEvidence ?? [])],
    dateOrderEvidence: [...(confirmed ? [`Manually set to ${dateOrder}`] : []), ...evidence.dateOrderEvidence],
  };

  // --- Stages 4-9: normalization ----------------------------------------
  const messages: ChatMessage[] = [];
  const participantMap = new Map<string, ChatParticipant>();
  let systemEventCount = 0;
  let multilineCount = 0;
  let attachmentReferenceCount = 0;
  let groupPhraseHits = 0;
  let unparsedDateCount = 0;
  let previousMs: number | undefined;
  let outOfOrderCount = 0;

  for (const [index, record] of records.entries()) {
    if (index % 256 === 0) yield;
    const messageDiagnostics: string[] = [];
    if (record.hadDirectionalMarks) {
      messageDiagnostics.push("Invisible directional marks (U+200E/U+200F) removed from this record");
    }

    const ts = resolveTimestamp(record.dateRaw, record.timeRaw, record.meridiem, dateOrder, confirmed);
    messageDiagnostics.push(...ts.diagnostics);
    if (!ts.iso) unparsedDateCount += 1;

    const remainder = record.remainder;
    const remainderLower = remainder.toLowerCase();
    const groupRule = SYSTEM_RULES.find((r) => r.scope === "group" && r.re.test(remainderLower));
    const split = splitSender(remainder);

    let senderName: string | undefined;
    let bodyText = remainder;
    let isSystemEvent = false;
    let systemActor: string | undefined;
    let systemLabel: string | undefined;

    const senderLooksLikeEvent = split.sender ? SUSPICIOUS_SENDER_WORDS.test(split.sender) : false;

    // A confidently split "Sender: body" line is a normal message unless the "sender" itself reads like an
    // event. Without this, ordinary text such as "Bob: I think she left" matched a group rule on its body.
    if (groupRule && (!split.confident || senderLooksLikeEvent)) {
      isSystemEvent = true;
      systemLabel = groupRule.label;
      const actorMatch = groupRule.actor?.exec(remainder);
      if (actorMatch && actorMatch[1].trim().length <= 60) systemActor = actorMatch[1].trim();
      bodyText = remainder;
      if (groupRule.id !== "e2e-notice") groupPhraseHits += 1;
    } else if (!split.confident) {
      const notice = SYSTEM_RULES.find(r => r.scope === "message" && r.re.test(remainder.trim()));
      isSystemEvent = Boolean(notice);
      systemLabel = notice?.label;
      if (!notice) messageDiagnostics.push("Sender or notice type unknown. Original text retained.");
    } else {
      senderName = split.sender;
      bodyText = split.body;
      const messageRule = SYSTEM_RULES.find((r) => r.scope === "message" && r.re.test(bodyText.trim().toLowerCase()));
      if (messageRule) {
        isSystemEvent = true;
        systemLabel = messageRule.label;
      }
    }

    const marker = systemLabel === "Message deleted" ? "deleted"
      : /<(?:this message was edited|edited)>[ \t]*$/i.test(record.continuation.at(-1) ?? bodyText) ? "edited" : undefined;
    const extraction = extractAttachments(bodyText);
    attachmentReferenceCount += extraction.attachments.length;

    const attachments: ChatAttachment[] = extraction.attachments.map((a, ai) => ({
      id: `a-${index}-${ai}-${stableId(`${record.lineStart}:${a.filename ?? a.category}`)}`,
      filename: a.filename ?? "",
      category: a.category,
      status: a.status,
      statusReason: a.statusReason,
      source: a.source,
    }));

    let type: MessageType = "text";
    if (isSystemEvent && attachments.length === 0) type = "system";
    else if (attachments.length > 0) {
      const first = attachments[0];
      const implied = extraction.attachments[0].impliedType;
      if (implied) type = implied;
      else {
        type =
          first.category === "image" ? "image"
          : first.category === "video" ? "video"
          : first.category === "audio" ? "audio"
          : first.category === "sticker" ? "sticker"
          : first.category === "document" ? "document"
          : "unknown";
      }
      if (extraction.attachments.some((a) => a.source === "inferred")) {
        messageDiagnostics.push("Attachment reference inferred from a bare filename in the message body");
      }
    } else if (isSystemEvent) type = "system";

    if (record.continuation.length) multilineCount++;
    const parts = extraction.attachments.length && !extraction.body ? record.continuation : [extraction.body, ...record.continuation];
    bodyText = parts.join("\n");

    if (extraction.markers.length > 0 && extraction.attachments.every((a) => a.source === "omitted-marker")) {
      messageDiagnostics.push("Attachment is referenced but not named in the export");
    }

    let senderId: string | undefined;
    if (senderName) {
      const key = senderName.normalize("NFC");
      const existing = participantMap.get(key);
      if (existing) {
        existing.messageCount += 1;
        senderId = existing.id;
      } else {
        senderId = `p-${stableId(key)}`;
        participantMap.set(key, {
          id: senderId,
          displayName: senderName,
          sourceName: senderName,
          firstSeenSequence: index,
          messageCount: 1,
        });
      }
    }

    if (ts.ms !== undefined && previousMs !== undefined && ts.ms < previousMs) {
      outOfOrderCount += 1;
      messageDiagnostics.push("Timestamp is earlier than the previous record; source order preserved anyway");
    }
    if (ts.ms !== undefined) previousMs = ts.ms;

    const bodyForId = bodyText.slice(0, 24);
    messages.push({
      id: `m-${index}-${stableId(`${record.lineStart}|${record.rawTimestamp}|${senderName ?? ""}|${bodyForId}`)}`,
      sequence: index,
      rawTimestamp: record.rawTimestamp,
      dateState: ts.state,
      marker,
      timestampIso: ts.iso,
      timestampMs: ts.ms,
      timestampPrecision: ts.precision,
      senderId,
      senderName,
      systemActor,
      type,
      body: bodyText,
      attachments,
      isSystemEvent,
      sourceLineStart: record.lineStart + 1,
      sourceLineEnd: record.lineStart + 1 + record.continuation.length,
      diagnostics: messageDiagnostics.length > 0 ? messageDiagnostics : [],
    });

    if (systemLabel) {
      const last = messages[messages.length - 1];
      last.diagnostics = [...last.diagnostics, `Classified as "${systemLabel}"`];
    }
  }

  const participants = [...participantMap.values()].sort((a, b) => (a.firstSeenSequence ?? 0) - (b.firstSeenSequence ?? 0));
  const kindResult = detectKind(participants.length, messages.filter((m) => m.isSystemEvent).length, groupPhraseHits);
  systemEventCount = messages.filter((m) => m.isSystemEvent).length;

  if (unparsed.length > 0) {
    diagnostics.push(`${unparsed.length.toLocaleString()} block(s) had no recognizable timestamp header and were kept as unparsed records`);
  }
  if (unparsedDateCount > 0) diagnostics.push(`${unparsedDateCount.toLocaleString()} timestamp(s) could not be parsed; the raw text is preserved on those messages`);
  if (outOfOrderCount > 0) diagnostics.push(`${outOfOrderCount.toLocaleString()} record(s) are out of chronological order in the source file; original order was kept`);
  if (detection.dateOrderAmbiguous) diagnostics.push("Date convention is ambiguous: confirm DD/MM or MM/DD in Detection Review");
  if (!originConfirmed) diagnostics.push("Export origin is unknown.");

  if (!confirmed && messages.length && messages.every(m => m.dateState === "invalid")) detection.dateState = "invalid";
  const timed = messages.filter((m) => m.timestampIso);
  const title = deriveTitle(options, participants);

  return {
    review: { lines, unparsed, separators, options },
    messages,
    participants,
    detection,
    kind: kindResult.kind,
    kindEvidence: [...kindResult.evidence, ...detection.kindEvidence],
    title,
    unparsed,
    diagnostics,
    firstTimestampIso: timed[0]?.timestampIso,
    lastTimestampIso: timed[timed.length - 1]?.timestampIso,
    stats: {
      lineCount: lines.length,
      messageCount: messages.length,
      systemEventCount,
      multilineCount,
      attachmentReferenceCount,
    },
  };
}

/**
 * Titles are only derived from names present in the archive, or from the
 * participants actually found. Never invented.
 */
export function deriveTitle(options: ParseOptions, participants: ChatParticipant[]): string {
  const candidates: string[] = [options.sourceFileName, options.containerName ?? ""];
  for (const raw of candidates) {
    if (!raw) continue;
    const base = raw.replace(/\.[a-z0-9]+$/i, "");
    const withMatch = /whatsapp chat with (.+)$/i.exec(base) ?? /chat with (.+)$/i.exec(base);
    if (withMatch && withMatch[1].trim().length > 0) return withMatch[1].trim();
    const groupMatch = /(.+?)\s*[-–]\s*_chat$/i.exec(base) ?? /^(.+?)_chat$/i.exec(base);
    if (groupMatch && groupMatch[1].trim().length > 0) return groupMatch[1].trim();
  }
  if (options.containerName) {
    const base = options.containerName.replace(/\.[a-z0-9]+$/i, "");
    if (base && !/^_chat$/i.test(base)) return base;
  }
  if (participants.length === 1) return participants[0].displayName;
  if (participants.length === 2) return participants.map((p) => p.displayName).join(" & ");
  if (participants.length > 2) return `${participants[0].displayName} + ${participants.length - 1} participants`;
  return options.sourceFileName.replace(/\.[a-z0-9]+$/i, "") || "Untitled conversation";
}

export function buildChatDocument(
  parse: ParseResult,
  importSummaryFields: {
    sourceFileName: string;
    sourceFilePath: string;
    /** Scopes the conversation id to one archive so identical paths in two archives do not collide. */
    idSalt?: string;
    parseDurationMs: number;
    skippedLines?: number;
    unreferencedMediaCount: number;
    attachmentsMatched: number;
    attachmentsMissing: number;
    attachmentsAmbiguous: number;
    attachmentsUnsupported: number;
  },
): ChatDocument {
  const { idSalt, ...summaryFields } = importSummaryFields;
  const doc: ChatDocument = {
    schemaVersion: SCHEMA_VERSION,
    historyScope: parse.review.options.partial ? "partial" : "unknown",
    sourceArchiveId: idSalt,
    id: `c-${stableId(idSalt ? `${idSalt}::${summaryFields.sourceFilePath}` : summaryFields.sourceFilePath)}`,
    title: parse.title,
    kind: parse.kind,
    participants: parse.participants,
    messages: parse.messages,
    sourcePlatform: parse.detection.platform,
    detection: parse.detection,
    dateConvention: parse.detection.dateOrder,
    firstTimestampIso: parse.firstTimestampIso,
    lastTimestampIso: parse.lastTimestampIso,
    importSummary: {
      attachmentsLinked: summaryFields.attachmentsMatched + summaryFields.attachmentsUnsupported,
      attachmentsOmitted: parse.messages.reduce((n,m) => n + m.attachments.filter(a => a.status === "omitted").length, 0),
      attachmentsManual: 0, pendingCandidateCount: 0,
      ...summaryFields,
      skippedLines: parse.unparsed.reduce((n,r) => n + r.sourceLineEnd - r.sourceLineStart + 1, 0),
      separatorLines: parse.review.separators.reduce((n,r) => n + r.sourceLineEnd - r.sourceLineStart + 1, 0),
      unresolvedDates: parse.messages.filter(m => !m.timestampIso).length,
      lineCount: parse.stats.lineCount,
      messageCount: parse.stats.messageCount,
      systemEventCount: parse.stats.systemEventCount,
      multilineCount: parse.stats.multilineCount,
      parsedAt: new Date().toISOString(),
      diagnostics: parse.diagnostics,
      encoding: parse.detection.encoding,
    },
  };
  sources.set(doc, parse.review);
  return doc;
}
