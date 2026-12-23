import { linkLabel } from "../associate";
/**
 * Export serializers: TXT, JSON, HTML.
 *
 * All output is generated from the normalized document. Imported text is
 * escaped everywhere; nothing from the archive is ever injected as markup.
 */

import { SCHEMA_VERSION, type ChatDocument, type ChatMessage } from "../types";
import { registry } from "../resources";
import { safeDownloadName } from "./filenames";
import { categoryAllowed, exportHeader, exportTitle, mediaAllowed, type ExportOptions } from "./options";

export const EXPORT_FILE_BASE = "conversation";

export function selectMessages(doc: ChatDocument, options: ExportOptions): ChatMessage[] {
  const { selection } = options;
  const selected = new Set(selection.messageIds);
  const participants = new Set(selection.participantIds);
  return doc.messages.filter((m) => {
    if (!options.includeSystemEvents && m.isSystemEvent) return false;
    if (selection.mode === "all") return true;
    if (selection.mode === "date-range") {
      if (m.timestampMs === undefined) return false;
      if (selection.dateFrom !== undefined && m.timestampMs < selection.dateFrom) return false;
      if (selection.dateTo !== undefined && m.timestampMs > selection.dateTo) return false;
      return true;
    }
    if (selection.mode === "participants") {
      return !!m.senderId && participants.has(m.senderId);
    }
    if (selection.mode === "month") return (m.timestampIso?.slice(0, 7) ?? "undated") === selection.month;
    return selected.has(m.id);
  });
}

export function exportFileName(doc: ChatDocument, ext: string, options: ExportOptions): string {
  const safe = doc.title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48)
    .toLowerCase();
  const stamp = new Date().toISOString().slice(0, 10);
  return `${safe || EXPORT_FILE_BASE}-${stamp}-${options.appearance}.${ext}`;
}

type ExportMeta = Pick<ExportOptions, "title" | "header" | "mediaCategories">;

export function toTxt(doc: ChatDocument, messages: ChatMessage[], meta: ExportMeta = {}): string {
  const lines: string[] = [];
  lines.push(`# ${exportTitle(doc, meta)}`);
  for (const h of exportHeader(meta).split("\n").filter(Boolean)) lines.push(`# ${h}`);
  lines.push(`# Reconstructed locally by WhatsApp Export Reconstructor on ${new Date().toISOString()}`);
  lines.push("# Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.");
  lines.push(
    `# Source platform: ${doc.sourcePlatform} | Date convention: ${doc.dateConvention} | Records: ${messages.length}`,
  );
  if (messages.length)
    lines.push(
      `# Source records ${messages[0].sequence + 1} to ${messages[messages.length - 1].sequence + 1} (selected records only, in file order)`,
    );
  lines.push(`# Participants: ${doc.participants.map((p) => p.displayName).join(", ") || "none identified"}`);
  lines.push("");
  let lastDay = "";
  for (const m of messages) {
    const day = m.timestampIso ? m.timestampIso.slice(0, 10) : "";
    if (day && day !== lastDay) {
      lastDay = day;
      lines.push("", `--- ${day} ---`, "");
    }
    const who = m.isSystemEvent
      ? m.systemActor
        ? `${m.systemActor} (system)`
        : "system"
      : (m.senderName ?? "unknown sender");
    const ts = m.rawTimestamp || m.timestampIso || "undated";
    const attach = m.attachments
      .filter((a) => categoryAllowed(a, meta))
      .map(
        (a) =>
          `[${a.category}:${a.status}${linkLabel(a) ? ` · ${linkLabel(a)} · ${a.linkedFilename ?? ""}` : ""}${a.filename ? ` ${a.filename}` : ""}${a.status === "ambiguous" && a.candidateEntryIds?.length ? ` (${a.candidateEntryIds.length} candidates)` : ""}]`,
      )
      .join(" ");
    lines.push(`[${ts}] ${who}: ${m.body}${attach ? ` ${attach}` : ""}`);
  }
  lines.push("");
  lines.push(
    "# Attachment status legend: matched = linked, omitted = export did not name the file, missing = named but absent,",
  );
  lines.push(
    "#                          ambiguous = several candidates, unsupported = linked without a preview or removed by redaction.",
  );
  return lines.join("\n");
}

export function toJson(doc: ChatDocument, messages: ChatMessage[], meta: ExportMeta = {}): string {
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    generator: {
      name: "WhatsApp Export Reconstructor",
      processedLocally: true,
      exportedAt: new Date().toISOString(),
      note: "All identifiers prefixed p-/m-/a-/c- are generated locally and are not WhatsApp identifiers.",
    },
    export: {
      title: exportTitle(doc, meta),
      header: exportHeader(meta) || null,
      recordCount: messages.length,
      firstSourceRecord: messages.length ? messages[0].sequence + 1 : null,
      lastSourceRecord: messages.length ? messages[messages.length - 1].sequence + 1 : null,
      schemaNote:
        "schemaVersion identifies the layout of this file; see docs/EXPORT_SCHEMA.md. Provenance is in conversation.importSummary and conversation.detection; diagnostics are per record and in importSummary.diagnostics.",
    },
    conversation: {
      id: doc.id,
      title: doc.title,
      kind: doc.kind,
      sourcePlatform: doc.sourcePlatform,
      dateConvention: doc.dateConvention,
      historyScope: doc.historyScope,
      firstTimestamp: doc.firstTimestampIso ?? null,
      lastTimestamp: doc.lastTimestampIso ?? null,
      participants: doc.participants.map((p) => ({
        id: p.id,
        displayName: p.displayName,
        firstSeenSequence: p.firstSeenSequence ?? null,
        messageCount: p.messageCount,
      })),
      detection: {
        platform: doc.detection.platform,
        originConfirmed: doc.detection.originConfirmed,
        dateState: doc.detection.dateState,
        platformConfidence: doc.detection.platformConfidence,
        platformEvidence: doc.detection.platformEvidence,
        dateOrder: doc.detection.dateOrder,
        dateOrderAmbiguous: doc.detection.dateOrderAmbiguous,
        dateOrderEvidence: doc.detection.dateOrderEvidence,
        clock: doc.detection.clock,
        encoding: doc.detection.encoding,
        boundaryPattern: doc.detection.boundaryPatternId,
      },
      importSummary: doc.importSummary,
    },
    messages: messages.map((m) => ({
      id: m.id,
      sequence: m.sequence,
      rawTimestamp: m.rawTimestamp,
      dateState: m.dateState,
      marker: m.marker ?? null,
      timestampIso: m.timestampIso ?? null,
      timestampPrecision: m.timestampPrecision,
      senderId: m.senderId ?? null,
      senderName: m.senderName ?? null,
      systemActor: m.systemActor ?? null,
      type: m.type,
      body: m.body,
      isSystemEvent: m.isSystemEvent,
      sourceLines: [m.sourceLineStart, m.sourceLineEnd],
      diagnostics: m.diagnostics,
      attachments: m.attachments.map((a) => ({
        id: a.id,
        filename: a.filename || null,
        source: a.source,
        linked: Boolean(a.entryId),
        linkedFilename: a.linkedFilename ?? null,
        linkMethod: a.linkMethod ?? null,
        preview: a.preview ?? null,
        userLinked: a.linkMethod === "manual" || a.linkMethod === "external",
        originalPath: a.originalPath ?? null,
        mimeType: a.mimeType ?? null,
        category: a.category,
        status: a.status,
        statusReason: a.statusReason,
        candidateEntryIds: a.candidateEntryIds ?? [],
        size: a.size ?? null,
      })),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export interface HtmlExportResult {
  html: string;
  embeddedMedia: number;
  skippedMedia: string[];
}

export async function toHtml(
  doc: ChatDocument,
  messages: ChatMessage[],
  options: ExportOptions,
  onProgress?: (done: number, total: number) => void,
  shouldCancel?: () => boolean,
): Promise<HtmlExportResult> {
  const dark = options.theme === "dark";
  const faithful = options.appearance === "faithful";
  const skippedMedia: string[] = [];
  let embeddedMedia = 0;

  const palette = faithful
    ? dark
      ? { bg: "#0b141a", in: "#202c33", out: "#005c4b", text: "#e9edef", meta: "#8696a0", chip: "#182229" }
      : { bg: "#efeae2", in: "#ffffff", out: "#d9fdd3", text: "#111b21", meta: "#667781", chip: "#ffffff" }
    : dark
      ? { bg: "#0e1512", in: "#1b2320", out: "#123b31", text: "#e8efec", meta: "#8aa39b", chip: "#16211d" }
      : { bg: "#f6f8f7", in: "#ffffff", out: "#e6f4ef", text: "#0b141a", meta: "#5b6b67", chip: "#ffffff" };

  const parts: string[] = [];
  parts.push(`<!doctype html><html lang="en"><head><meta charset="utf-8">`);
  parts.push(`<meta name="viewport" content="width=device-width,initial-scale=1">`);
  // The exported file carries no script and may only load its own embedded data: media.
  parts.push(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`,
  );
  parts.push(`<meta name="referrer" content="no-referrer">`);
  parts.push(`<title>${escapeHtml(exportTitle(doc, options))} - reconstructed chat</title>`);
  parts.push(`<style>
:root{color-scheme:${dark ? "dark" : "light"}}
*{box-sizing:border-box}
body{margin:0;background:${palette.bg};color:${palette.text};font:15px/1.45 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:0}
.wrap{max-width:860px;margin:0 auto;padding:24px 16px 64px}
header.doc{border-bottom:1px solid ${dark ? "#2a3a35" : "#dfe5e2"};padding-bottom:16px;margin-bottom:20px}
h1{font-size:22px;margin:0 0 6px;letter-spacing:-0.01em}
.meta{color:${palette.meta};font-size:13px}
.day{display:flex;justify-content:center;margin:20px 0 12px}
.day span{background:${palette.chip};color:${palette.meta};border-radius:8px;padding:4px 10px;font-size:12px;font-weight:600}
.row{display:flex;margin:2px 0}
.row.out{justify-content:flex-end}
.bubble{max-width:78%;background:${palette.in};border-radius:8px;padding:6px 9px 8px;position:relative;box-shadow:0 1px 0 ${dark ? "#00000040" : "#0000000f"}}
.row.out .bubble{background:${palette.out}}
.sender{font-size:12.5px;font-weight:600;margin-bottom:2px}
.body{white-space:pre-wrap;word-break:break-word}
.stamp{font-size:11px;color:${palette.meta};text-align:right;margin-top:3px}
.sys{display:flex;justify-content:center;margin:6px 0}
.sys div{background:${palette.chip};color:${palette.meta};font-size:12.5px;border-radius:8px;padding:5px 10px;max-width:86%;text-align:center}
.att{margin-top:6px;border:1px solid ${dark ? "#33443f" : "#e2e8e5"};border-radius:6px;padding:8px;font-size:13px;background:${dark ? "#0f1a17" : "#fbfcfb"}}
.att.missing{border-style:dashed;color:${palette.meta}}
.att img{max-width:260px;display:block;border-radius:4px}
.att audio,.att video{width:260px;max-width:100%;display:block}
footer.doc{margin-top:32px;border-top:1px solid ${dark ? "#2a3a35" : "#dfe5e2"};padding-top:12px;color:${palette.meta};font-size:12px}
.legend{margin-top:8px}
.wrap{overflow-wrap:anywhere}
header.doc,footer.doc{background:${palette.chip};padding:16px;border-radius:16px}
header.doc .meta{margin-top:4px}
header.doc summary{cursor:pointer;font-size:13px;font-weight:600;color:${dark ? "#8be7b9" : "#116859"};padding-top:6px}
.row{margin:5px 0}
.bubble{max-width:min(86%,620px);padding:6px 10px;border-radius:10px}
.stamp{float:right;line-height:16px;margin:4px 0 0 12px;font-variant-numeric:tabular-nums}
.sys .stamp{float:none;text-align:center;margin:1px 0}
.body{display:inline;unicode-bidi:plaintext;white-space:pre-wrap}
.att:has(img),.att:has(video){padding:0;border:none;background:none;margin:0 -6px 3px}
.att img,.att video{max-width:100%;width:auto;height:auto;max-height:420px;object-fit:contain;border-radius:8px}
.att.sticker img{width:128px;max-height:128px}
.att div{padding:3px 6px;font-size:11px;overflow-wrap:anywhere}
${
  faithful
    ? `body{background-image:radial-gradient(${dark ? "#d1ede617" : "#81562914"} 1px,transparent 1px);background-size:18px 18px}
.in .bubble{border-top-left-radius:1px}.out .bubble{border-top-right-radius:1px}
.bubble::before{content:"";position:absolute;top:0;border:5px solid transparent}
.in .bubble::before{right:100%;border-top-color:${palette.in};border-right-color:${palette.in}}
.out .bubble::before{left:100%;border-top-color:${palette.out};border-left-color:${palette.out}}`
    : ""
}
@media(max-width:540px){.wrap{padding:12px 14px}.bubble{max-width:89%}}
@media print{body{background:none}.row,.sys{break-inside:avoid}.bubble{border:1px solid #b8c6c4}.day{break-after:avoid}.wrap{max-width:none;padding:0}}
</style></head><body><div class="wrap">`);

  parts.push(`<header class="doc"><h1>${escapeHtml(exportTitle(doc, options))}</h1>`);
  const headerText = exportHeader(options);
  if (headerText) parts.push(`<div class="meta" style="white-space:pre-wrap">${escapeHtml(headerText)}</div>`);
  parts.push(
    `<div class="meta">${doc.kind === "group" ? "Group conversation" : doc.kind === "direct" ? "One-to-one conversation" : "Conversation type not determinable"} · ${messages.length.toLocaleString()} records · ${doc.participants.length} participant(s)</div>`,
  );
  parts.push(
    `<details><summary>About this reconstruction</summary><div class="meta">Source platform: ${doc.sourcePlatform} · date convention: ${doc.dateConvention} · encoding: ${doc.importSummary.encoding}</div>`,
  );
  parts.push(
    `<div class="meta">Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.</div><div class="meta">Participants: ${escapeHtml(doc.participants.map((p) => p.displayName).join(", ") || "none identified")}</div></details></header>`,
  );

  let lastDay = "";
  for (let i = 0; i < messages.length; i += 1) {
    if (i % 500 === 0 && shouldCancel) await new Promise((resolve) => setTimeout(resolve, 0));
    if (shouldCancel?.()) throw new Error("Export cancelled");
    const m = messages[i];
    const day = m.timestampIso ? m.timestampIso.slice(0, 10) : "";
    if (day && day !== lastDay) {
      lastDay = day;
      parts.push(`<div class="day"><span>${escapeHtml(day)}</span></div>`);
    }
    if (m.isSystemEvent && !m.senderName && !m.attachments.length) {
      parts.push(
        `<div class="sys"><div><bdi dir="auto">${escapeHtml(m.body || "System event")}</bdi><div class="stamp">${escapeHtml(m.rawTimestamp)}</div></div></div>`,
      );
      continue;
    }
    const mine = options.meId !== undefined && m.senderId === options.meId;
    parts.push(`<div class="row ${mine ? "out" : "in"}"><div class="bubble">`);
    if ((!faithful || !mine) && (m.senderName || m.systemActor)) {
      parts.push(`<div class="sender" dir="auto">${escapeHtml(m.senderName ?? m.systemActor ?? "")}</div>`);
    }
    for (const a of m.attachments) {
      const cls = `att ${a.status}${a.category === "sticker" ? " sticker" : ""}`;
      let inner = "";
      const entry = a.entryId ? findEntry(a.entryId) : null;
      if (!a.redacted && mediaAllowed(a, options) && a.status !== "missing" && entry) {
        const dataUrl = await registry.getDataUrl(entry);
        if (dataUrl) {
          embeddedMedia += 1;
          const mime = entry.mime ?? "";
          if (mime.startsWith("image/") && !entry.flags.includes("active-content")) {
            inner = `<img src="${dataUrl}" alt="${escapeHtml(a.filename || "attachment")}">`;
          } else if (mime.startsWith("video/")) {
            inner = `<video controls src="${dataUrl}"></video>`;
          } else if (mime.startsWith("audio/")) {
            inner = `<audio controls src="${dataUrl}"></audio>`;
          } else {
            inner = `<a href="${dataUrl}" download="${escapeHtml(safeDownloadName(a.linkedFilename || a.filename))}">Download ${escapeHtml(a.linkedFilename || a.filename)}</a>`;
          }
        } else {
          skippedMedia.push(
            `${a.linkedFilename || a.filename || "attachment"} (over the 12 MiB embedding limit or could not be read)`,
          );
        }
      } else if (options.includeMedia && a.status !== "missing" && entry && !categoryAllowed(a, options)) {
        inner = "";
      }
      parts.push(
        `<div class="${cls}">${inner}<div>${escapeHtml(a.filename || `${a.category} attachment`)} · ${a.status}${linkLabel(a) ? ` · ${linkLabel(a)} · ${escapeHtml(a.linkedFilename ?? "")}` : ""}${a.status === "missing" || a.status === "ambiguous" ? ` - ${escapeHtml(a.statusReason)}` : ""}</div></div>`,
      );
    }
    if (m.body) parts.push(`<div class="body" dir="auto">${escapeHtml(m.body)}</div>`);
    parts.push(
      `<div class="stamp" title="${escapeHtml(m.rawTimestamp)}">${escapeHtml(faithful && day ? m.timestampIso?.slice(11, 16) || m.rawTimestamp : m.rawTimestamp)}</div>`,
    );
    parts.push(`</div></div>`);
    onProgress?.(i + 1, messages.length);
  }

  parts.push(
    `<footer class="doc"><div>Reconstructed locally in your browser. No message content left this device.</div>`,
  );
  parts.push(
    `<div class="legend">Attachment status: matched · omitted · missing · ambiguous · unsupported. Media embedded: ${embeddedMedia}. Skipped: ${skippedMedia.length}.</div>`,
  );
  parts.push(
    `<div class="legend">Diagnostics recorded during import: ${doc.importSummary.diagnostics.length}.</div></footer>`,
  );
  if (skippedMedia.length)
    parts.push(
      "<section><h2>Files left out of this HTML</h2><ul>" +
        skippedMedia.map((name) => "<li>" + escapeHtml(name) + "</li>").join("") +
        "</ul></section>",
    );
  parts.push(`</div></body></html>`);

  return { html: parts.join(""), embeddedMedia, skippedMedia };
}

// Entry lookup is provided by the caller through registration below.
let entryLookup: ((id: string) => import("../types").ArchiveEntry | null) | null = null;
export function registerEntryLookup(fn: (id: string) => import("../types").ArchiveEntry | null): void {
  entryLookup = fn;
}
function findEntry(id: string) {
  return entryLookup ? entryLookup(id) : null;
}

export function describeSelection(doc: ChatDocument, options: ExportOptions): string {
  const sel = options.selection;
  const day = (ms?: number) => (ms === undefined ? "open" : new Date(ms).toISOString().slice(0, 10));
  switch (sel.mode) {
    case "all":
      return doc.historyScope === "partial" ? "all records in this partial export" : "all imported records";
    case "date-range":
      return `date range ${day(sel.dateFrom)} to ${day(sel.dateTo)} (wall-clock dates as written in the export)`;
    case "participants": {
      const names = (sel.participantIds ?? []).map(
        (id) => doc.participants.find((p) => p.id === id)?.displayName ?? id,
      );
      return `participants: ${names.join(", ") || "none selected"}`;
    }
    case "month":
      return sel.month === "undated" ? "records without a confirmed date" : "month " + sel.month;
    case "marked":
      return "bookmarks, pins and favorites";
    case "matches":
      return "all matching records in this conversation";
    case "selected":
      return `${(sel.messageIds ?? []).length} individually selected or search-result records`;
  }
}

export const EXPORT_SUMMARY_DISCLAIMER =
  "This summary describes the selection only. It does not certify that the source export is complete or authentic.";

/** Plain-text export summary used in the ZIP bundle and shown before download. */
export function buildExportSummary(
  doc: ChatDocument,
  messages: ChatMessage[],
  options: ExportOptions,
  generatedAt = new Date(),
): string[] {
  const cats =
    options.mediaCategories && options.mediaCategories.length > 0 ? options.mediaCategories.join(", ") : "all";
  const first = messages.find((m) => m.timestampIso)?.timestampIso;
  const last = [...messages].reverse().find((m) => m.timestampIso)?.timestampIso;
  const attachments = messages.reduce((n, m) => n + m.attachments.length, 0);
  return [
    `Title: ${exportTitle(doc, options)}`,
    ...(exportHeader(options) ? [`Header: ${exportHeader(options).replace(/\n/g, " / ")}`] : []),
    `Source conversation: ${doc.title} (local id ${doc.id}; not a WhatsApp identifier)`,
    `Selection: ${describeSelection(doc, options)}`,
    `Records exported: ${messages.length} of ${doc.importSummary.messageCount}`,
    `Observed range in export: ${first ?? "n/a"} to ${last ?? "n/a"}`,
    `System events: ${options.includeSystemEvents ? "included" : "excluded"}`,
    `Media: ${options.includeMedia ? `included (categories: ${cats})` : "not included"}; attachment references in selection: ${attachments}`,
    `Generated locally: ${generatedAt.toISOString()}`,
    EXPORT_SUMMARY_DISCLAIMER,
  ];
}
