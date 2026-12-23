import JSZip from "jszip";
import { findPhones, findEmails } from "../redaction/detect";
import { buildDocumentationBundle, type Provenance } from "../evidence";
import type { ArchiveEntry } from "../types";
import { toCsv } from "./csv";
import { buildZipBundle, renderPdf, svgToPng } from "./raster";
import { toHtml, toJson, toTxt, exportFileName } from "./serialize";
import { exportFeasibility, type ExportFormat } from "./options";
import type { PreparedExport } from "./prepare";
import type { SvgRenderResult } from "./svg";
import { printTranscript, type PrintData } from "./print";
import {
  buildMany,
  pause,
  guard,
  hashNote,
  check,
  digest,
  checkArchive,
  reviewMedia,
  selectionHistory,
  type Stop,
} from "./review";

interface OutputRequest {
  format: ExportFormat;
  parts: PreparedExport[];
  entries: Map<string, ArchiveEntry>;
  provenance: Provenance;
  ruleLabels: string[];
  layout: () => Promise<SvgRenderResult>;
  progress: (label: string, value?: number) => void;
  stop: Stop;
}
export interface FileResult {
  name: string;
  blob: Blob;
  report: string;
  summary: string;
  manifestHash?: string;
}
export async function generateOutput(request: OutputRequest): Promise<FileResult | { print: PrintData }> {
  const { format, parts, entries, provenance, ruleLabels, layout, progress, stop } = request;
  const first = parts[0],
    { doc, options, messages, protectedStrings } = first;
  const total = parts.reduce((sum, p) => sum + p.messages.length, 0);
  const redacted = parts.some((p) => !!p.redaction);
  const multi = parts.length > 1;
  if (!total || parts.some((part) => !part.messages.length))
    throw new Error("Choose a range with records in each included chat.");
  const feasible = exportFeasibility(format, total);
  if (!feasible.ok) throw new Error(feasible.reason);
  if (multi && format !== "zip") throw new Error("Choose a ZIP to export several conversations.");
  const nameFor = (ext: string) =>
    exportFileName(doc, ext, options).replace(/(\.[^.]+)$/, (suffix) =>
      options.selection.mode === "month" ? "-" + options.selection.month + suffix : suffix,
    );
  let name = nameFor(format);
  let visual:
    | { pages: number; width: number; height: number; unit: string; scale: number; theme: string; appearance: string }
    | undefined;
  let blob: Blob;
  let skipped: string[] = [];
  let manifestHash: string | undefined;
  const media = parts.map((part) => reviewMedia(part.messages, part.options, entries, multi ? "batch" : format));
  const files: { path: string; sizeBytes: number; sha256: string }[] = [];
  const onProgress = (done: number, count: number, label: string) =>
    progress(label, count ? done / count : undefined);
  progress("Preparing a local copy");
  await pause(stop, 180);
  // Check fields before line wrapping, escaping, or conversion to pixels.
  for (const part of parts) {
    if (!part.protectedStrings) continue;
    for (const field of [part.options.title, part.options.header]) {
      if (
        field &&
        ((part.rules?.phoneNumbers && findPhones(field).length) ||
          (part.rules?.emailAddresses && findEmails(field).length))
      )
        throw new Error(
          "Privacy check blocked the download. Remove the phone number or email address from the title or header.",
        );
    }
    guard(
      [{ name: "title.txt", text: [part.options.title, part.options.header, part.doc.title].join("\n") }],
      part.protectedStrings,
    );
    for (let i = 0; i < part.messages.length; i += 1000) {
      const text = part.messages
        .slice(i, i + 1000)
        .flatMap((m) => [
          m.senderName,
          m.systemActor,
          m.body,
          ...m.attachments.flatMap((a) => [a.filename, a.linkedFilename, a.originalPath]),
        ])
        .join("\n");
      guard([{ name: "records.txt", text }], part.protectedStrings);
      await pause(stop);
    }
  }
  if (multi) {
    progress("Writing separate transcripts");
    const batch = await buildMany(parts, entries, stop);
    name =
      options.selection.mode === "month"
        ? "separate-conversations-" + options.selection.month + ".zip"
        : "separate-conversations.zip";
    blob = batch.blob;
    manifestHash = await digest(new Blob([batch.manifest]), stop);
  } else if (format === "print") {
    const print = await printTranscript(first, stop);

    check(stop);
    return { print };
  } else if (format === "html" || format === "json" || format === "txt" || format === "csv") {
    let text: string;
    if (format === "html") {
      const rendered = await toHtml(
        doc,
        messages,
        options,
        (done, count) => {
          if (done % 100 === 0) progress("Writing HTML", done / count);
        },
        stop,
      );
      text = rendered.html;
      skipped = rendered.skippedMedia;
      if (rendered.embeddedMedia !== media[0].copies)
        throw new Error(
          "A planned attachment could not be embedded. Check the file or exclude media before exporting.",
        );
    } else
      text =
        format === "json"
          ? toJson(doc, messages, options)
          : format === "txt"
            ? toTxt(doc, messages, options)
            : toCsv(doc, messages, options);
    const mime = { txt: "text/plain", csv: "text/csv", json: "application/json", html: "text/html" }[format];
    blob = new Blob([text], { type: mime + ";charset=utf-8" });
    if (protectedStrings) guard([{ name, text: await blob.text() }], protectedStrings);
  } else if (format === "documentation" || format === "zip") {
    progress("Building the file list");
    const input = { doc, messages, options, entriesById: entries, shouldCancel: stop, onProgress };
    if (format === "documentation") {
      const result = await buildDocumentationBundle({
        ...input,
        provenance,
        redaction: first.redaction ? { summary: first.redaction.summary, rules: ruleLabels } : undefined,
        protectedStrings,
      });
      if (result.leaks.length)
        throw new Error("Privacy check blocked this documentation bundle. Review the redaction rules.");
      blob = result.blob;
      name =
        options.selection.mode === "month"
          ? result.fileName.replace(".zip", "-" + options.selection.month + ".zip")
          : result.fileName;
      manifestHash = result.manifestSha256 ?? undefined;
      skipped = result.mediaSkipped;
    } else {
      const result = await buildZipBundle(input);
      blob = result.blob;
      skipped = result.mediaSkipped;
      name = nameFor("zip");
    }
    if (skipped.length)
      throw new Error("A planned attachment could not be copied. Check the file or exclude it before exporting.");
  } else {
    const result = await layout();
    const pages = result.pages;
    const scale = format === "svg" ? 1 : options.scale;
    visual = {
      pages: pages.length,
      width: options.pageWidth * scale,
      height: options.pageHeight * scale,
      unit: format === "svg" ? "viewBox" : "px",
      scale,
      theme: options.theme,
      appearance: options.appearance,
    };
    if (!pages.length) throw new Error("No pages were prepared.");
    if (result.embeddedMedia !== media[0].copies)
      throw new Error("A planned image could not be read. Exclude the image and try again.");
    for (const [i, page] of pages.entries())
      guard([{ name: "page-" + (i + 1) + ".svg", text: page.svg }], protectedStrings);
    if (format === "pdf") {
      progress("Encoding image pages");
      blob = await renderPdf(pages, options.scale, stop);
    } else {
      const zip = new JSZip();
      const single = pages.length === 1;
      let one: Blob | undefined;
      for (const [i, page] of pages.entries()) {
        await pause(stop);
        progress("Encoding page " + (i + 1) + " of " + pages.length, i / pages.length);
        const pageBlob =
          format === "svg"
            ? new Blob([page.svg], { type: "image/svg+xml;charset=utf-8" })
            : (await svgToPng(page.svg, page.width, page.height, options.scale, i)).blob;
        if (single) one = pageBlob;
        else {
          const path = "page-" + String(i + 1).padStart(4, "0") + "." + format;
          zip.file(path, new Uint8Array(await pageBlob.arrayBuffer()));
          files.push({ path, sizeBytes: pageBlob.size, sha256: await digest(pageBlob, stop) });
        }
      }
      if (one) blob = one;
      else {
        name = nameFor("zip").replace(/\.zip$/, "-" + format + "-pages.zip");
        zip.file(
          "manifest.json",
          JSON.stringify(
            {
              files,
              visual,
              records: total,
              history: selectionHistory(first),
              media: media[0],
              omittedCount: media[0].omitted.length,
              note: hashNote,
            },
            null,
            2,
          ),
        );
        blob = await zip.generateAsync({ type: "blob", compression: format === "svg" ? "DEFLATE" : "STORE" });
      }
    }
  }
  progress("Checking the file before download");
  await pause(stop);
  if (protectedStrings && !multi && name.endsWith(".zip")) await checkArchive(blob, protectedStrings, stop);
  const output = { path: name, sizeBytes: blob.size, sha256: await digest(blob, stop) };
  const report = JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      output,
      format,
      visual,
      selections: parts.map((part) => ({
        mode: part.options.selection.mode,
        records: part.messages.length,
        firstSourceRecord: part.messages[0].sequence + 1,
        lastSourceRecord: part.messages[part.messages.length - 1].sequence + 1,
      })),
      manifestHash,
      records: total,
      redacted,
      media,
      history: parts.map(selectionHistory),
      check: redacted ? "Text and filenames checked. Media contents were not inspected." : "No redaction requested.",
      note: hashNote,
    },
    null,
    2,
  );
  for (const part of parts)
    guard(
      [
        { name, text: "" },
        { name: "file-report.json", text: report },
      ],
      part.protectedStrings,
    );
  const summary =
    total.toLocaleString() +
    " records · " +
    media.reduce((sum, m) => sum + m.omitted.length, 0) +
    " attachment references without files." +
    (redacted ? " Text and file names checked. Media contents were not inspected." : "");
  await pause(stop);
  return { blob, name, report, summary, manifestHash };
}
