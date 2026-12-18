import { linkLabel } from "../associate";
/**
 * CSV export.
 *
 * - RFC 4180 quoting; CRLF row terminators; multiline bodies stay inside one quoted field.
 * - UTF-8 with an optional BOM so spreadsheet apps read non-ASCII text correctly.
 * - Fixed, documented columns (CSV_COLUMNS). Local ids are NOT WhatsApp ids.
 * - Spreadsheet formula injection: a text cell that starts with = + - @ tab or CR is prefixed with
 *   a single quote so it is read as text. This changes the stored text by one leading character
 *   and is on by default; the JSON export keeps the exact original text.
 */

import type { ChatDocument, ChatMessage } from "../types";
import { categoryAllowed, type ExportOptions } from "./options";

export const CSV_COLUMNS = [
  "conversation_local_id",
  "message_local_id",
  "sequence",
  "timestamp_as_written",
  "timestamp_wallclock_iso",
  "sender",
  "message_type",
  "is_system_event",
  "body",
  "attachment_count",
  "attachment_filenames",
  "attachment_statuses",
  "source_line_start",
  "source_line_end",
] as const;

export interface CsvOptions {
  neutralizeFormulas?: boolean;
  bom?: boolean;
  mediaCategories?: ExportOptions["mediaCategories"];
}

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvField(value: string | number | boolean | undefined | null, opts: { text?: boolean; neutralize?: boolean } = {}): string {
  let v = value === undefined || value === null ? "" : String(value);
  if (opts.text && opts.neutralize && FORMULA_START.test(v)) v = `'${v}`;
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function toCsv(doc: ChatDocument, messages: ChatMessage[], options: CsvOptions = {}): string {
  const neutralize = options.neutralizeFormulas !== false;
  const text = (v: string | undefined | null) => csvField(v, { text: true, neutralize });
  const rows: string[] = [CSV_COLUMNS.join(",")];
  for (const m of messages) {
    const atts = m.attachments.filter((a) => categoryAllowed(a, { mediaCategories: options.mediaCategories }));
    rows.push(
      [
        csvField(doc.id),
        csvField(m.id),
        csvField(m.sequence + 1),
        text(m.rawTimestamp),
        csvField(m.timestampIso ?? ""),
        text(m.senderName ?? (m.systemActor ? m.systemActor : "")),
        csvField(m.type),
        csvField(m.isSystemEvent),
        text(m.body),
        csvField(atts.length),
        text(atts.map((a) => a.filename).filter(Boolean).join(" | ")),
        csvField(atts.map((a) => `${a.category}:${a.status}${linkLabel(a) ? ` · ${linkLabel(a)} · ${a.linkedFilename ?? ""}` : ""}${a.status === "ambiguous" && a.candidateEntryIds?.length ? ` (${a.candidateEntryIds.length} candidates)` : ""}`).join(" | ")),
        csvField(m.sourceLineStart),
        csvField(m.sourceLineEnd),
      ].join(","),
    );
  }
  return `${options.bom === false ? "" : "\ufeff"}${rows.join("\r\n")}\r\n`;
}
