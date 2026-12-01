import type { DateOrder, Platform } from "../types";

export type ExportFormat = "svg" | "png" | "pdf" | "html" | "json" | "txt" | "zip";

export type SelectionMode = "all" | "date-range" | "participants" | "selected";

export interface ExportSelection {
  mode: SelectionMode;
  dateFrom?: number;
  dateTo?: number;
  participantIds?: string[];
  messageIds?: string[];
}

export interface ExportOptions {
  selection: ExportSelection;
  includeMedia: boolean;
  includeSystemEvents: boolean;
  appearance: "faithful" | "modern";
  theme: "light" | "dark";
  /** PNG/PDF raster scale. 1 = screen, 2 = high resolution, 3 = print. */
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
  { id: "phone", label: "Phone screen", width: 420, height: 900 },
  { id: "wide", label: "Wide single column", width: 1000, height: 1400 },
];

export const FORMAT_INFO: { id: ExportFormat; label: string; kind: string; note: string }[] = [
  { id: "svg", label: "SVG", kind: "Vector", note: "Scalable text and layout. Embedded photos stay raster." },
  { id: "png", label: "PNG", kind: "Raster", note: "Configurable scale. Multiple pages are bundled into a ZIP." },
  { id: "pdf", label: "PDF", kind: "Paginated", note: "One page per sheet, rasterized from the SVG layout." },
  { id: "html", label: "HTML", kind: "Document", note: "Self-contained file, media embedded as data URIs." },
  { id: "json", label: "JSON", kind: "Data", note: "Normalized schema including detection evidence and diagnostics." },
  { id: "txt", label: "TXT", kind: "Text", note: "Readable transcript preserving source order and line breaks." },
  { id: "zip", label: "ZIP bundle", kind: "Archive", note: "TXT + JSON + HTML plus the original, unmodified media files." },
];
