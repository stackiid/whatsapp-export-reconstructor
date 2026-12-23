import type { AttachmentCategory, ChatAttachment, ChatDocument, DateOrder, Platform } from "../types";

export type ExportFormat =
  | "svg"
  | "png"
  | "pdf"
  | "html"
  | "json"
  | "txt"
  | "csv"
  | "zip"
  | "documentation"
  | "print";

export type SelectionMode = "all" | "date-range" | "participants" | "selected" | "marked" | "matches" | "month";

export interface ExportSelection {
  mode: SelectionMode;
  month?: string;
  dateFrom?: number;
  dateTo?: number;
  participantIds?: string[];
  messageIds?: string[];
}

export interface ExportOptions {
  selection: ExportSelection;
  includeMedia: boolean;
  snapshotMedia?: boolean;
  /** Restricts which media categories are embedded/copied/listed. Empty or undefined means all categories. */
  mediaCategories?: AttachmentCategory[];
  includeSystemEvents: boolean;
  /** Custom document title. Falls back to the conversation title. */
  title?: string;
  /** Free-text report header printed under the title (plain text, never markup). */
  header?: string;
  /** Print "page X of N" in paged layouts (SVG, PNG, PDF). */
  pageNumbers: boolean;
  /** Set when redaction is active: copied media get neutral names and original paths are omitted. */
  anonymizeMediaNames?: boolean;
  appearance: "faithful" | "modern";
  theme: "light" | "dark";
  /** PNG/PDF raster scale. 1 = screen, 2 = high resolution, 3 = print, 4 = ultra. */
  scale: number;
  pageWidth: number;
  pageHeight: number;
  /** Participant the reader identifies as, used for left/right alignment. */
  meId?: string;
  /** Re-parse overrides carried into export metadata for traceability. */
  platformOverride?: Platform | "auto";
  dateOrderOverride?: DateOrder | "auto";
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  selection: { mode: "all" },
  includeMedia: true,
  includeSystemEvents: true,
  pageNumbers: true,
  appearance: "faithful",
  theme: "light",
  scale: 2,
  pageWidth: 825,
  pageHeight: 1125,
  meId: undefined,
};

export const PAGE_PRESETS: { id: string; label: string; width: number; height: number }[] = [
  { id: "a4", label: "A4 portrait (96 dpi)", width: 794, height: 1123 },
  { id: "letter", label: "US Letter portrait", width: 816, height: 1056 },
  { id: "phone", label: "Phone screen", width: 390, height: 844 },
  { id: "web", label: "Web chat", width: 960, height: 720 },
  { id: "wide", label: "Wide single column", width: 1000, height: 1400 },
];

export const FORMAT_INFO: { id: ExportFormat; label: string; kind: string; note: string }[] = [
  { id: "svg", label: "SVG", kind: "Vector", note: "Scalable text and layout. Embedded photos stay raster." },
  { id: "png", label: "PNG", kind: "Raster", note: "Configurable scale. Multiple pages are bundled into a ZIP." },
  {
    id: "pdf",
    label: "PDF · Image PDF",
    kind: "Raster",
    note: "Direct download. Pages are images with no searchable text.",
  },
  {
    id: "print",
    label: "Print / Save as PDF",
    kind: "Text",
    note: "Selectable text using the browser print dialog. No media files.",
  },
  { id: "html", label: "HTML", kind: "Document", note: "Self-contained file, media embedded as data URIs." },
  {
    id: "json",
    label: "JSON",
    kind: "Data",
    note: "Normalized schema including detection evidence and diagnostics.",
  },
  { id: "txt", label: "TXT", kind: "Text", note: "Readable transcript preserving source order and line breaks." },
  {
    id: "csv",
    label: "CSV",
    kind: "Table",
    note: "One row per record, fixed columns, UTF-8 with BOM. Formula-like cells are neutralized.",
  },
  {
    id: "documentation",
    label: "Documentation bundle",
    kind: "Archive",
    note: "Numbered transcript, processing record and a manifest with SHA-256 values for the source archive and every file.",
  },
  {
    id: "zip",
    label: "ZIP bundle",
    kind: "Archive",
    note: "TXT, JSON, CSV, HTML, manifest and the original, unmodified media files.",
  },
];

export const MEDIA_CATEGORIES: { id: AttachmentCategory; label: string }[] = [
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audio" },
  { id: "document", label: "Documents" },
  { id: "sticker", label: "Stickers" },
  { id: "other", label: "Other" },
];

/** True when the attachment passes the category restriction (no restriction = all pass). */
export function categoryAllowed(
  attachment: Pick<ChatAttachment, "category">,
  options: Pick<ExportOptions, "mediaCategories">,
): boolean {
  const list = options.mediaCategories;
  return !list || list.length === 0 || list.includes(attachment.category);
}

/** True when the attachment's bytes may be embedded or copied into an export. */
export function mediaAllowed(
  attachment: Pick<ChatAttachment, "category">,
  options: Pick<ExportOptions, "includeMedia" | "mediaCategories">,
): boolean {
  return options.includeMedia && categoryAllowed(attachment, options);
}

export function exportTitle(
  doc: Pick<ChatDocument, "title"> & Partial<Pick<ChatDocument, "historyScope">>,
  options: Pick<ExportOptions, "title">,
): string {
  const custom = options.title?.replace(/\s+/g, " ").trim();
  const title = custom ? custom.slice(0, 120) : doc.title;
  return doc.historyScope === "partial" ? `${title} · Partial history` : title;
}

export function exportHeader(options: Pick<ExportOptions, "header">): string {
  return (options.header ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 600);
}

/** Raster layouts hold every page in memory; refuse clearly instead of exhausting the tab. */
export const RASTER_MESSAGE_LIMIT = 30_000;

export function exportFeasibility(
  format: ExportFormat,
  messageCount: number,
): { ok: true } | { ok: false; reason: string } {
  if ((format === "png" || format === "pdf") && messageCount > RASTER_MESSAGE_LIMIT) {
    return {
      ok: false,
      reason: `${messageCount.toLocaleString()} records would need more page images than a browser tab can hold. PNG and PDF are limited to ${RASTER_MESSAGE_LIMIT.toLocaleString()} records per export. Narrow the date range or participants, or choose TXT, CSV, JSON, HTML or ZIP, which have no such limit.`,
    };
  }
  return { ok: true };
}
