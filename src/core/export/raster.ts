/**
 * Raster output (PNG), paginated PDF, ZIP bundle and download helpers.
 *
 * The PDF writer is dependency free: it embeds one JPEG per page using a
 * DCTDecode image XObject. PDF output is therefore raster, which is a
 * documented limitation; SVG export is the vector option.
 */

import JSZip from "jszip";
import { registry } from "../resources";
import type { ArchiveEntry, ChatDocument, ChatMessage } from "../types";
import { exportTitle, mediaAllowed, type ExportOptions } from "./options";
import { buildExportSummary, toJson, toTxt, toHtml } from "./serialize";
import { toCsv } from "./csv";
import { safeDownloadName } from "./filenames";
import { check, digest, reviewMedia, hashNote, pause } from "./review";

const enc = new TextEncoder();

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface RasterPage {
  blob: Blob;
  width: number;
  height: number;
  index: number;
}

async function svgToImage(svg: string, width: number, height: number): Promise<HTMLImageElement> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("The browser could not rasterize the SVG page"));
      img.src = url;
    });
    if (img.width === 0) {
      img.width = width;
      img.height = height;
    }
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
  }
}

export async function svgToPng(
  svg: string,
  width: number,
  height: number,
  scale: number,
  index: number,
): Promise<RasterPage> {
  const img = await svgToImage(svg, width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Canvas 2D is unavailable in this browser, so PNG export cannot run");
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encoding failed in this browser");
  return { blob, width: canvas.width, height: canvas.height, index };
}

async function svgToJpegBytes(
  svg: string,
  width: number,
  height: number,
  scale: number,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const img = await svgToImage(svg, width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Canvas 2D is unavailable in this browser, so PDF export cannot run");
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { bytes, width: canvas.width, height: canvas.height };
}

export async function renderPdf(
  pages: { svg: string; width: number; height: number }[],
  scale: number,
  stop?: () => boolean,
): Promise<Blob> {
  const images: { bytes: Uint8Array; w: number; h: number }[] = [];
  for (const page of pages) {
    await pause(stop);
    const { bytes, width, height } = await svgToJpegBytes(page.svg, page.width, page.height, scale);
    images.push({ bytes, w: width, h: height });
  }
  const pdf = buildPdf(images.map((im) => ({ jpeg: im.bytes, widthPx: im.w / scale, heightPx: im.h / scale })));
  return new Blob([pdf as unknown as BlobPart], { type: "application/pdf" });
}

export interface PdfPageInput {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/** Minimal PDF 1.4 writer: one DCTDecode image per page, uncompressed content streams. */
export function buildPdf(pages: PdfPageInput[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 unused so object numbers align
  let length = 0;

  const pushText = (text: string) => {
    const bytes = enc.encode(text);
    chunks.push(bytes);
    length += bytes.length;
  };
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    length += bytes.length;
  };
  const startObject = (num: number) => {
    offsets[num] = length;
    pushText(`${num} 0 obj\n`);
  };
  const endObject = () => pushText("\nendobj\n");

  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  startObject(1);
  pushText("<< /Type /Catalog /Pages 2 0 R >>");
  endObject();

  const kids = pages.map((_p, i) => `${3 + i * 3} 0 R`).join(" ");
  startObject(2);
  pushText(`<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  endObject();

  pages.forEach((page, i) => {
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imageObj = 5 + i * 3;
    // 96 css px -> 72 pt
    const wPt = Math.round((page.widthPx / 96) * 72 * 100) / 100;
    const hPt = Math.round((page.heightPx / 96) * 72 * 100) / 100;

    startObject(pageObj);
    pushText(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imageObj} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentObj} 0 R >>`,
    );
    endObject();

    const content = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = enc.encode(content);
    startObject(contentObj);
    pushText(`<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushText("\nendstream");
    endObject();

    startObject(imageObj);
    pushText(
      `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
    );
    pushBytes(page.jpeg);
    pushText("\nendstream");
    endObject();
  });

  const xrefOffset = length;
  const size = pages.length * 3 + 3;
  pushText(`xref\n0 ${size}\n`);
  pushText("0000000000 65535 f \n");
  for (let i = 1; i < size; i += 1) {
    const off = offsets[i] ?? 0;
    pushText(`${String(off).padStart(10, "0")} 00000 n \n`);
  }
  pushText(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

export interface ZipBundleInput {
  doc: ChatDocument;
  messages: ChatMessage[];
  options: ExportOptions;
  entriesById: Map<string, ArchiveEntry>;
  onProgress?: (done: number, total: number, label: string) => void;
  shouldCancel?: () => boolean;
}

export interface ZipBundleResult {
  blob: Blob;
  mediaIncluded: number;
  mediaSkipped: string[];
}

export async function buildZipBundle(input: ZipBundleInput): Promise<ZipBundleResult> {
  const { doc, messages, options, entriesById } = input;
  const zip = new JSZip();
  const html = await toHtml(doc, messages, { ...options, includeMedia: false }, undefined, input.shouldCancel);

  const outputs: { name: string; blob: Blob | string }[] = [
    { name: "conversation.txt", blob: toTxt(doc, messages, options) },
    { name: "conversation.json", blob: toJson(doc, messages, options) },
    { name: "conversation.csv", blob: toCsv(doc, messages, { mediaCategories: options.mediaCategories }) },
    { name: "conversation.html", blob: html.html },
  ];
  for (const out of outputs) zip.file(out.name, out.blob, { compression: "DEFLATE" });

  const manifest: string[] = [
    `Conversation: ${exportTitle(doc, options)}`,
    ...buildExportSummary(doc, messages, options),
    `Records exported: ${messages.length}`,
    `Kind: ${doc.kind}`,
    `Detected platform: ${doc.sourcePlatform} (confidence ${doc.detection.platformConfidence})`,
    `Date convention: ${doc.dateConvention}${doc.detection.dateOrderAmbiguous ? " (unresolved)" : ""}`,
    `Source encoding: ${doc.importSummary.encoding}`,
    `Appearance: ${options.appearance}, theme: ${options.theme}, media included: ${options.includeMedia}`,
    `Generated locally at ${new Date().toISOString()}`,
    "",
    "Detection evidence:",
    ...doc.detection.platformEvidence.map((e) => `  - ${e}`),
    ...doc.detection.dateOrderEvidence.map((e) => `  - ${e}`),
    "",
    "Import diagnostics:",
    ...doc.importSummary.diagnostics.map((d) => `  - ${d}`),
    "",
    "Attachment legend: matched | omitted | missing | ambiguous | unsupported",
    "",
    "Files in this bundle:",
    "  conversation.txt   readable transcript",
    "  conversation.json  normalized data (schema v3)",
    "  conversation.csv   one row per record, fixed columns, UTF-8 with BOM",
    "  manifest.json      machine-readable file list with SHA-256 values",
    "  conversation.html  self-contained document without embedded media",
    "  media/             original attachment bytes, unmodified",
  ];

  const paths = new Map<string, string>();
  let mediaIncluded = 0;
  const mediaSkipped: string[] = [];
  const mediaFiles: { path: string; sizeBytes: number; sha256: string | null; originalPath: string | null }[] = [];
  if (options.includeMedia) {
    const wanted = new Map<string, ArchiveEntry>();
    for (const m of messages) {
      for (const a of m.attachments) {
        if (!a.entryId || !mediaAllowed(a, options)) continue;
        const entry = entriesById.get(a.entryId);
        if (entry && !wanted.has(entry.id)) wanted.set(entry.id, entry);
      }
    }
    const total = wanted.size;
    let done = 0;
    for (const entry of wanted.values()) {
      if (input.shouldCancel?.()) throw new Error("Export cancelled");
      const blob = await registry.getBlob(entry);
      done += 1;
      const anonymous = options.anonymizeMediaNames === true;
      const label = anonymous ? `attachment ${done}` : entry.name;
      input.onProgress?.(done, total, `Copying ${label}`);
      if (!blob) {
        mediaSkipped.push(`${label} (could not be extracted)`);
        continue;
      }
      const ext = anonymous ? (entry.extension ? `.${entry.extension.replace(/[^a-z0-9]/gi, "").slice(0, 8)}` : "") : "";
      const baseName = anonymous
        ? `attachment-${String(done).padStart(4, "0")}${ext}`
        : safeDownloadName(entry.name, `attachment-${done}`);
      const uniqueName = uniquePath(zip, `media/${baseName}`, done);
      paths.set(entry.id, uniqueName);
      zip.file(uniqueName, new Uint8Array(await blob.arrayBuffer()));
      mediaIncluded += 1;
      const hashed = await digest(blob, input.shouldCancel);
      mediaFiles.push({
        path: uniqueName,
        sizeBytes: blob.size,
        sha256: hashed,
        originalPath: anonymous ? null : entry.path,
      });
    }
  }

  manifest.push("", `Media files copied unchanged: ${mediaIncluded}`, `Media skipped: ${mediaSkipped.length}`);
  mediaSkipped.forEach((s) => manifest.push(`  - ${s}`));
  const mediaReview = reviewMedia(messages, options, entriesById, "zip");
  manifest.push(
    "",
    "Omitted attachment references: " + mediaReview.omitted.length,
    ...mediaReview.omitted.map((row) => "#" + row.record + " " + row.file + " — " + row.reason),
    hashNote,
  );
  const report = manifest.join("\n");
  zip.file("manifest.txt", report, { compression: "DEFLATE" });
  outputs.push({ name: "manifest.txt", blob: report });

  const files: { path: string; sizeBytes: number; sha256: string | null }[] = [];
  for (const out of outputs) {
    const blob = typeof out.blob === "string" ? new Blob([out.blob], { type: "text/plain" }) : out.blob;
    files.push({ path: out.name, sizeBytes: blob.size, sha256: await digest(blob, input.shouldCancel) });
  }
  const manifestJson = {
    manifestVersion: 1,
    generatedAt: new Date().toISOString(),
    generator: "WhatsApp Export Reconstructor (browser-only)",
    conversation: {
      localId: doc.id,
      title: exportTitle(doc, options),
      note: "Local ids are generated by this application and are not WhatsApp identifiers.",
    },
    summary: buildExportSummary(doc, messages, options),
    files: [...files, ...mediaFiles],
    history: [
      "Selected in source order",
      options.anonymizeMediaNames ? "Redaction applied to a copy" : "No redaction",
      "Wrote transcripts",
      "Copied allowed originals",
      "Computed SHA-256",
    ],
    references: messages.flatMap((m) =>
      m.attachments.map((a, i) => ({
        record: m.sequence + 1,
        attachment: i + 1,
        path: paths.get(a.entryId ?? "") ?? null,
      })),
    ),
    omitted: mediaReview.omitted,
    omittedCount: mediaReview.omitted.length + mediaSkipped.length,
    media: mediaFiles,
    mediaSkipped,
    note: "SHA-256 values identify exact bytes. They do not prove who created a file or that its content is authentic.",
  };
  zip.file("manifest.json", JSON.stringify(manifestJson, null, 2), { compression: "DEFLATE" });

  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" }, (meta) => {
    if (meta.percent) input.onProgress?.(0, 0, `Compressing bundle ${Math.round(meta.percent)}%`);
  });
  check(input.shouldCancel);
  return { blob, mediaIncluded, mediaSkipped };
}

function uniquePath(zip: JSZip, path: string, fallbackIndex: number): string {
  if (!zip.file(path)) return path;
  const dot = path.lastIndexOf(".");
  const base = dot > 0 ? path.slice(0, dot) : path;
  const ext = dot > 0 ? path.slice(dot) : "";
  let index = fallbackIndex;
  while (zip.file(base + "-" + index + ext)) index++;
  return base + "-" + index + ext;
}
