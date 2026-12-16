import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import { DEFAULT_EXPORT_OPTIONS, FORMAT_INFO, MEDIA_CATEGORIES, PAGE_PRESETS, exportFeasibility, type ExportFormat, type ExportOptions, type SelectionMode } from "@/core/export/options";
import { toCsv } from "@/core/export/csv";
import type { AttachmentCategory } from "@/core/types";
import { buildExportSummary, exportFileName, registerEntryLookup, toJson, toTxt, toHtml } from "@/core/export/serialize";
import { prepareFromRedaction, redactForExport } from "@/core/export/prepare";
import { EMPTY_RULES, previewRedaction, rulesActive, scanForLeaks, REDACTED_SOURCE, type LeakFinding, type ProtectedStrings, type RedactionRules } from "@/core/redaction";
import { buildDocumentationBundle } from "@/core/evidence";
import { renderSvgPages } from "@/core/export/svg";
import { buildZipBundle, downloadBlob, renderPdf, svgToPng } from "@/core/export/raster";
import { IconAlert, IconArrowLeft, IconCheck, IconClose, IconDownload, IconDoc, IconLayers } from "@/components/icons";
import { Callout, Divider, Progress, Segmented, Sheet, Switch } from "@/components/ui";

const PREVIEW_CAP = 400;

class DisclosureError extends Error {
  constructor(public readonly findings: LeakFinding[]) {
    super("Disclosure check failed");
  }
}

function describeRules(r: RedactionRules, participantTotal: number): string[] {
  const out: string[] = [];
  if (r.participantIds.length > 0) out.push(`participant names replaced (${r.participantIds.length} of ${participantTotal} participants${r.includeNameParts ? ", including name parts" : ""})`);
  if (r.phoneNumbers) out.push("phone numbers removed");
  if (r.emailAddresses) out.push("email addresses removed");
  if (r.messageIds.length > 0) out.push(`text removed from ${r.messageIds.length} selected record(s)`);
  if (r.dateRange) out.push("text removed from records inside a chosen date range");
  if (r.attachmentIds.length > 0) out.push(`${r.attachmentIds.length} attachment(s) removed`);
  if (r.sourceFileNames) out.push("source file names removed");
  return out;
}

/**
 * The preview is rasterized by the browser through an <img> element rather than
 * injected as markup, so imported content can never become live HTML here.
 */
function SvgPreview({ page }: { page: { svg: string; width: number; height: number } }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const blob = new Blob([page.svg], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [page.svg]);

  return (
    <div
      className="mx-auto flex overflow-hidden rounded-[var(--radius-sm)] border border-[var(--line)] bg-white shadow-[var(--shadow-2)]"
      style={{ aspectRatio: `${page.width} / ${page.height}`, maxHeight: "68vh" }}
    >
      {url ? <img src={url} alt={`Export layout preview, page showing ${page.width} by ${page.height} units`} className="h-full w-full object-contain" /> : null}
    </div>
  );
}

export default function ExportScreen() {
  const doc = useActiveDoc();
  const entriesById = useApp((s) => s.entriesById);
  const setScreen = useApp((s) => s.setScreen);
  const appTheme = useApp((s) => s.theme);
  const appAppearance = useApp((s) => s.appearance);
  const meId = useApp((s) => s.meId);
  const selectedIds = useApp((s) => s.selectedIds);
  const setToast = useApp((s) => s.setToast);
  const archives = useApp((s) => s.archives);
  const redactMessageIds = useApp((s) => s.redactMessageIds);
  const clearRedactMessages = useApp((s) => s.clearRedactMessages);

  const [format, setFormat] = useState<ExportFormat>("svg");
  const [rangeMode, setRangeMode] = useState<SelectionMode>(useApp.getState().selectedIds.length > 0 && useApp.getState().screen === "export" ? "selected" : "all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [includeSystem, setIncludeSystem] = useState(true);
  const [title, setTitle] = useState("");
  const [header, setHeader] = useState("");
  const [pageNumbers, setPageNumbers] = useState(true);
  const [categories, setCategories] = useState<AttachmentCategory[]>([]);
  const [redactParticipants, setRedactParticipants] = useState<string[]>([]);
  const [nameParts, setNameParts] = useState(true);
  const [redactPhones, setRedactPhones] = useState(false);
  const [redactEmails, setRedactEmails] = useState(false);
  const [redactSource, setRedactSource] = useState(false);
  const [redactFrom, setRedactFrom] = useState("");
  const [redactTo, setRedactTo] = useState("");
  const [redactAttachments, setRedactAttachments] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [attachmentFilter, setAttachmentFilter] = useState("");
  const [scale, setScale] = useState(2);
  const [preset, setPreset] = useState("a4");
  const [appearance, setAppearance] = useState<"faithful" | "modern">(appAppearance);
  const [theme, setTheme] = useState<"light" | "dark">(appTheme);

  const [busy, setBusy] = useState<"preview" | "generate" | null>(null);
  const [progress, setProgress] = useState<{ label: string; value: number | null } | null>(null);
  const [pages, setPages] = useState<{ svg: string; width: number; height: number; index: number }[] | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);

  useEffect(() => {
    registerEntryLookup((id) => entriesById.get(id) ?? null);
  }, [entriesById]);

  useEffect(() => setAppearance(appAppearance), [appAppearance]);
  useEffect(() => setTheme(appTheme), [appTheme]);

  const pagePreset = PAGE_PRESETS.find((p) => p.id === preset) ?? PAGE_PRESETS[0];

  const options: ExportOptions = useMemo(
    () => ({
      ...DEFAULT_EXPORT_OPTIONS,
      selection: {
        mode: rangeMode,
        dateFrom: dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : undefined,
        dateTo: dateTo ? Date.parse(`${dateTo}T23:59:59Z`) : undefined,
        participantIds,
        messageIds: selectedIds,
      },
      includeMedia,
      mediaCategories: categories,
      includeSystemEvents: includeSystem,
      title,
      header,
      pageNumbers,
      appearance,
      theme,
      scale,
      pageWidth: pagePreset.width,
      pageHeight: pagePreset.height,
      meId,
    }),
    [rangeMode, dateFrom, dateTo, participantIds, includeMedia, categories, includeSystem, title, header, pageNumbers, appearance, theme, scale, pagePreset, selectedIds, meId],
  );

  const rules = useMemo<RedactionRules>(
    () => ({
      ...EMPTY_RULES,
      participantIds: redactParticipants,
      includeNameParts: nameParts,
      phoneNumbers: redactPhones,
      emailAddresses: redactEmails,
      messageIds: redactMessageIds,
      dateRange: redactFrom || redactTo ? { fromMs: redactFrom ? Date.parse(`${redactFrom}T00:00:00Z`) : undefined, toMs: redactTo ? Date.parse(`${redactTo}T23:59:59Z`) : undefined } : undefined,
      attachmentIds: redactAttachments,
      sourceFileNames: redactSource,
    }),
    [redactParticipants, nameParts, redactPhones, redactEmails, redactMessageIds, redactFrom, redactTo, redactAttachments, redactSource],
  );
  const redacting = rulesActive(rules);
  // Redaction is the expensive step and does not depend on title, header or layout options, so it is cached separately.
  const redactionResult = useMemo(() => (doc ? redactForExport(doc, rules) : undefined), [doc, rules]);
  const prepared = useMemo(() => (doc ? prepareFromRedaction(doc, options, redactionResult) : null), [doc, options, redactionResult]);
  const outDoc = prepared?.doc ?? doc;
  const outOptions = prepared?.options ?? options;
  const messages = useMemo(() => prepared?.messages ?? [], [prepared]);
  const previewMessages = useMemo(() => messages.slice(0, PREVIEW_CAP), [messages]);
  const isRaster = format === "png" || format === "pdf";
  const summary = useMemo(() => (outDoc ? buildExportSummary(outDoc, messages, outOptions) : []), [outDoc, messages, outOptions]);
  const feasibility = exportFeasibility(format, messages.length);
  const redactionPreview = useMemo(() => (previewOpen && doc && redacting ? previewRedaction(doc, rules, 40) : null), [previewOpen, doc, rules, redacting]);
  const attachmentChoices = useMemo(() => {
    if (!attachmentsOpen || !doc) return [];
    const needle = attachmentFilter.trim().toLowerCase();
    const out: { id: string; name: string; category: string; sequence: number }[] = [];
    for (const m of doc.messages) for (const a of m.attachments) {
      const name = a.filename ?? "(unnamed)";
      if (needle && !name.toLowerCase().includes(needle)) continue;
      out.push({ id: a.id, name, category: a.category, sequence: m.sequence + 1 });
      if (out.length >= 300) return out;
    }
    return out;
  }, [attachmentsOpen, doc, attachmentFilter]);

  const buildPages = async (list = messages) =>
    renderSvgPages({
      doc: outDoc!,
      messages: list,
      options: outOptions,
      entriesById,
      shouldCancel: () => cancelRef.current,
      onProgress: (page, done, total) => setProgress({ label: `Laying out page ${page} · record ${done.toLocaleString()} of ${total.toLocaleString()}`, value: total > 0 ? done / total : null }),
    });

  const runPreview = async () => {
    if (!doc) return;
    cancelRef.current = false;
    setBusy("preview");
    setError(null);
    setResult(null);
    try {
      setProgress({ label: "Laying out preview", value: null });
      const rendered = await buildPages(previewMessages);
      setPages(rendered.pages);
      setPreviewIndex(0);
      const note =
        messages.length > PREVIEW_CAP
          ? ` Preview covers the first ${PREVIEW_CAP.toLocaleString()} of ${messages.length.toLocaleString()} selected records; generating the file renders all of them.`
          : "";
      setResult(
        `${rendered.pages.length.toLocaleString()} page(s) laid out. ${rendered.embeddedMedia.toLocaleString()} media embedded, ${rendered.skippedMedia.length.toLocaleString()} skipped.${note}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  /** Refuses to hand out a redacted file that still contains a protected value. Findings carry no values. */
  const guardText = (files: { name: string; text: string }[], protectedStrings: ProtectedStrings | undefined): LeakFinding[] => {
    if (!protectedStrings) return [];
    const findings = scanForLeaks(files, protectedStrings);
    if (findings.length > 0) throw new DisclosureError(findings);
    return findings;
  };

  const generate = async () => {
    if (!doc || !prepared || !outDoc) return;
    cancelRef.current = false;
    setBusy("generate");
    setError(null);
    setResult(null);
    const protectedStrings = prepared.protectedStrings;
    const checked = redacting ? " Disclosure check passed: the generated output was re-read and no protected value was found." : "";
    try {
      if (messages.length === 0) throw new Error("The current selection contains no records. Widen the range or clear the participant filter.");
      const feasible = exportFeasibility(format, messages.length);
      if (!feasible.ok) throw new Error(feasible.reason);
      const fileNameFor = (ext: string) => exportFileName(outDoc, ext, outOptions);

      if (format === "txt") {
        setProgress({ label: "Serializing transcript", value: 0.5 });
        const text = toTxt(outDoc, messages, outOptions);
        guardText([{ name: fileNameFor("txt"), text }], protectedStrings);
        downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), fileNameFor("txt"));
        setResult(`TXT written: ${messages.length.toLocaleString()} records, ${formatBytes(new Blob([text]).size)}.${checked}`);
      } else if (format === "json") {
        setProgress({ label: "Serializing normalized data", value: 0.5 });
        const text = toJson(outDoc, messages, outOptions);
        guardText([{ name: fileNameFor("json"), text }], protectedStrings);
        downloadBlob(new Blob([text], { type: "application/json;charset=utf-8" }), fileNameFor("json"));
        setResult(`JSON written with schema v2: ${messages.length.toLocaleString()} records, ${formatBytes(new Blob([text]).size)}.${checked}`);
      } else if (format === "csv") {
        setProgress({ label: "Serializing table", value: 0.5 });
        const text = toCsv(outDoc, messages, { mediaCategories: categories });
        guardText([{ name: fileNameFor("csv"), text }], protectedStrings);
        downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), fileNameFor("csv"));
        setResult(`CSV written: ${messages.length.toLocaleString()} rows, ${formatBytes(new Blob([text]).size)}. UTF-8 with BOM. Cells that start with = + - or @ are prefixed with ' so spreadsheets read them as text.${checked}`);
      } else if (format === "html") {
        setProgress({ label: "Rendering self-contained HTML", value: null });
        const rendered = await toHtml(outDoc, messages, outOptions, (done, total) =>
          setProgress({ label: `Rendering record ${done.toLocaleString()} of ${total.toLocaleString()}`, value: total > 0 ? done / total : null }),
        );
        guardText([{ name: fileNameFor("html"), text: rendered.html }], protectedStrings);
        const blob = new Blob([rendered.html], { type: "text/html;charset=utf-8" });
        downloadBlob(blob, fileNameFor("html"));
        setResult(
          `HTML written (${formatBytes(blob.size)}): ${rendered.embeddedMedia.toLocaleString()} media embedded as data URIs, ${rendered.skippedMedia.length.toLocaleString()} skipped.${checked}`,
        );
      } else if (format === "svg" || format === "png" || format === "pdf") {
        const rendered = await buildPages();
        setPages(rendered.pages);
        // Raster and PDF pages are drawn from these same SVG pages, so scanning them covers every output text.
        guardText([...rendered.pages.map((p, i) => ({ name: `page-${i + 1}.svg`, text: p.svg })), { name: fileNameFor(format), text: "" }], protectedStrings);
        if (format === "svg") {
          if (rendered.pages.length === 1) {
            const blob = new Blob([rendered.pages[0].svg], { type: "image/svg+xml;charset=utf-8" });
            downloadBlob(blob, fileNameFor("svg"));
            setResult(`SVG written: 1 page, ${formatBytes(blob.size)}. Text stays vector; photos remain raster.${checked}`);
          } else {
            const zip = new JSZip();
            rendered.pages.forEach((page, i) => zip.file(`${fileNameFor("svg").replace(/\.svg$/, "")}-page-${String(i + 1).padStart(3, "0")}.svg`, page.svg));
            const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
            downloadBlob(blob, fileNameFor("zip").replace(/\.zip$/, "-svg-pages.zip"));
            setResult(`SVG written: ${rendered.pages.length.toLocaleString()} pages bundled into a ZIP (${formatBytes(blob.size)}).${checked}`);
          }
        } else if (format === "png") {
          const zip = new JSZip();
          let single: Blob | null = null;
          for (let i = 0; i < rendered.pages.length; i += 1) {
            if (cancelRef.current) throw new Error("Export cancelled");
            setProgress({ label: `Rasterizing page ${i + 1} of ${rendered.pages.length}`, value: (i + 1) / rendered.pages.length });
            const page = rendered.pages[i];
            const raster = await svgToPng(page.svg, page.width, page.height, scale, i);
            if (rendered.pages.length === 1) single = raster.blob;
            else zip.file(`page-${String(i + 1).padStart(3, "0")}.png`, raster.blob);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
          if (single) {
            downloadBlob(single, fileNameFor("png"));
            setResult(`PNG written at ${scale}× scale: ${formatBytes(single.size)}. Raster output cannot be zoomed infinitely; use SVG for vector text.${checked}`);
          } else {
            const blob = await zip.generateAsync({ type: "blob" });
            downloadBlob(blob, fileNameFor("zip").replace(/\.zip$/, "-png-pages.zip"));
            setResult(`PNG written: ${rendered.pages.length.toLocaleString()} pages at ${scale}× scale, bundled into a ZIP (${formatBytes(blob.size)}).${checked}`);
          }
        } else {
          setProgress({ label: "Encoding PDF pages", value: 0.1 });
          const blob = await renderPdf(rendered.pages, Math.min(scale, 2));
          downloadBlob(blob, fileNameFor("pdf"));
          setResult(
            `PDF written: ${rendered.pages.length.toLocaleString()} page(s), ${formatBytes(blob.size)}. Pages are rasterized from the SVG layout, so text is not selectable in this build.${checked}`,
          );
        }
      } else if (format === "documentation") {
        setProgress({ label: "Building documentation bundle", value: null });
        const record = archives.find((a) => a.conversationIds.includes(doc.id));
        const parser = record?.report?.inspection?.parser ?? { id: "whatsapp", version: "unknown" };
        const bundle = await buildDocumentationBundle({
          doc: outDoc,
          messages,
          options: outOptions,
          provenance: {
            archiveName: redactSource ? REDACTED_SOURCE : record?.fileName ?? doc.importSummary.sourceFileName,
            archiveSha256: record?.sha256,
            archiveSha256Unavailable: record?.sha256 ? undefined : "The archive hash was not calculated for this session.",
            importedAt: record?.importedAt,
            sourceFilePath: outDoc.importSummary.sourceFilePath,
            parser,
            importDiagnostics: outDoc.importSummary.diagnostics,
          },
          entriesById,
          redaction: prepared.redaction ? { summary: prepared.redaction.summary, rules: describeRules(rules, doc.participants.length) } : undefined,
          protectedStrings,
          shouldCancel: () => cancelRef.current,
          onProgress: (done, total, label) => setProgress({ label, value: total > 0 ? done / total : null }),
        });
        if (bundle.leaks.length > 0) throw new DisclosureError(bundle.leaks);
        downloadBlob(bundle.blob, bundle.fileName);
        setResult(
          `Documentation bundle written (${formatBytes(bundle.blob.size)}): numbered transcript, processing record, manifest and ${bundle.mediaIncluded.toLocaleString()} media file(s). Manifest SHA-256: ${bundle.manifestSha256 ?? "not calculated"}. Record this value separately, because the bundle cannot contain its own hash.${checked}`,
        );
      } else {
        setProgress({ label: "Collecting original media", value: null });
        const bundle = await buildZipBundle({
          doc: outDoc,
          messages,
          options: outOptions,
          entriesById,
          shouldCancel: () => cancelRef.current,
          onProgress: (done, total, label) => setProgress({ label, value: total > 0 ? done / total : null }),
        });
        if (protectedStrings) {
          const zip = await JSZip.loadAsync(await bundle.blob.arrayBuffer());
          const files: { name: string; text: string }[] = [];
          for (const [name, entry] of Object.entries(zip.files)) {
            if (entry.dir) continue;
            files.push({ name, text: /\.(txt|json|csv|html|svg|md)$/i.test(name) ? await entry.async("string") : "" });
          }
          guardText([...files, { name: fileNameFor("zip"), text: "" }], protectedStrings);
        }
        downloadBlob(bundle.blob, fileNameFor("zip"));
        setResult(
          `ZIP bundle written (${formatBytes(bundle.blob.size)}): transcript, JSON, CSV, HTML, manifests and ${bundle.mediaIncluded.toLocaleString()} original media file(s) copied unmodified. ${bundle.mediaSkipped.length.toLocaleString()} skipped.${checked}`,
        );
      }
      setToast({ text: "Export downloaded to this device", tone: "ok" });
    } catch (err) {
      if (err instanceof DisclosureError) {
        const files = [...new Set(err.findings.map((f) => f.file))];
        const kinds = [...new Set(err.findings.map((f) => f.kind))].join(", ");
        setError(
          `Nothing was downloaded. The disclosure check found ${err.findings.reduce((n, f) => n + f.count, 0)} protected value(s) (${kinds}) in ${files.length} output file(s). Adjust the redaction rules, the title or the header, and try again.`,
        );
      } else {
        const message = err instanceof Error ? err.message : String(err);
        setError(/cancel/i.test(message) ? "Export cancelled. Nothing was downloaded and no temporary file was kept." : message);
      }
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconDoc size={24} />
        <h1 className="mt-3 text-[20px]">Nothing to export yet</h1>
        <p className="mt-2 text-[14px] text-[var(--text-3)]">Import an export first, then choose a format here.</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
          Go to import
        </button>
      </div>
    );
  }

  const previewPage = pages && pages[Math.min(previewIndex, pages.length - 1)];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="z-20 flex-none border-b border-[var(--line)] bg-[var(--surface)] safe-top">
        <div className="mx-auto flex max-w-[1120px] items-center gap-2 px-3 py-2.5">
          <button type="button" className="icon-btn" onClick={() => setScreen("conversation")} aria-label="Back to conversation">
            <IconArrowLeft />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Export
            </h1>
            <p className="truncate text-[12px] text-[var(--text-3)]">
              {messages.length.toLocaleString()} of {doc.messages.length.toLocaleString()} records selected · generated on this device
            </p>
          </div>
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1120px] gap-5 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* ------------------------------------------------------ controls */}
          <div className="space-y-4">
            <section className="card p-4">
              <span className="label">Format</span>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {FORMAT_INFO.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFormat(item.id)}
                    aria-pressed={format === item.id}
                    className={cn(
                      "rounded-[var(--radius)] border px-3 py-2.5 text-left transition-all",
                      format === item.id
                        ? "border-[var(--brand)] bg-[var(--brand-soft)] shadow-[var(--shadow-1)]"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)]",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold">{item.label}</span>
                      <span className="tag tag-muted">{item.kind}</span>
                    </span>
                    <span className="mt-1 block text-[12px] leading-snug text-[var(--text-3)]">{item.note}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="card p-4">
              <Segmented
                label="Range"
                value={rangeMode}
                options={[
                  { value: "all", label: "All records" },
                  { value: "date-range", label: "Dates" },
                  { value: "participants", label: "People" },
                  { value: "selected", label: `Selected (${selectedIds.length})` },
                ]}
                onChange={(value) => setRangeMode(value)}
              />
              {doc.historyScope === "partial" ? <p className="hint">Partial history · only imported records are available.</p> : null}
              {rangeMode === "date-range" && doc.importSummary.unresolvedDates > 0 ? <p className="hint">{doc.importSummary.unresolvedDates} unresolved timestamp(s) excluded from this date range.</p> : null}
              {rangeMode === "date-range" ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div>
                    <label className="hint mb-1 block" htmlFor="exp-from">
                      From
                    </label>
                    <input id="exp-from" type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                  </div>
                  <div>
                    <label className="hint mb-1 block" htmlFor="exp-to">
                      To
                    </label>
                    <input id="exp-to" type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                  </div>
                </div>
              ) : null}
              {rangeMode === "participants" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {doc.participants.map((p) => {
                    const on = participantIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="chip"
                        aria-pressed={on}
                        onClick={() => setParticipantIds(on ? participantIds.filter((id) => id !== p.id) : [...participantIds, p.id])}
                      >
                        {p.displayName}
                      </button>
                    );
                  })}
                  {doc.participants.length === 0 ? <span className="hint">No senders were identified in this export.</span> : null}
                </div>
              ) : null}
              {rangeMode === "selected" && selectedIds.length === 0 ? (
                <Callout tone="warn" title="No messages selected">
                  Open the conversation, tap <span className="font-semibold">Select messages</span>, choose records, then come back here.
                </Callout>
              ) : null}

              <Divider />
              <div className="divide-y divide-[var(--line)]">
                <Switch
                  checked={includeMedia}
                  onChange={setIncludeMedia}
                  label="Include media"
                  description="Embeds matched files. Originals are never recompressed or altered."
                />
                <Switch
                  checked={includeSystem}
                  onChange={setIncludeSystem}
                  label="Include system and group events"
                  description="Encryption notices, membership changes, deleted-message markers"
                />
                {(format === "svg" || isRaster) && (
                  <Switch checked={pageNumbers} onChange={setPageNumbers} label="Print page numbers" description="Adds “page X of N” to each page of paged layouts" />
                )}
              </div>

              {includeMedia ? (
                <div className="mt-3" role="group" aria-label="Media categories to include">
                  <span className="label">Media categories</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="chip" aria-pressed={categories.length === 0} onClick={() => setCategories([])}>
                      All
                    </button>
                    {MEDIA_CATEGORIES.map((c) => {
                      const on = categories.includes(c.id);
                      return (
                        <button key={c.id} type="button" className="chip" aria-pressed={on} onClick={() => setCategories(on ? categories.filter((x) => x !== c.id) : [...categories, c.id])}>
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="hint mt-1">Applies to embedded and copied media and to attachment columns in CSV. JSON always keeps every attachment reference.</p>
                </div>
              ) : null}

              <Divider />
              <div className="grid gap-3">
                <div>
                  <label className="label" htmlFor="exp-title">
                    Custom title
                  </label>
                  <input id="exp-title" className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={doc.title} />
                </div>
                <div>
                  <label className="label" htmlFor="exp-header">
                    Report header (plain text)
                  </label>
                  <textarea id="exp-header" className="input min-h-[64px]" maxLength={600} value={header} onChange={(e) => setHeader(e.target.value)} placeholder="Optional text printed under the title, for example a case or reference note" />
                </div>
              </div>

              <Divider />
              <fieldset className="space-y-3">
                <legend className="label">Redaction (optional, applied to a copy)</legend>
                <p className="hint">
                  You choose every rule. Redaction replaces or removes only what you select and what the patterns find. It will not catch nicknames, misspellings, addresses, text inside images or the
                  content of media files. Review the preview, and keep the original archive private.
                </p>
                <div>
                  <span className="label">Replace participant names with “Participant N”</span>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Participants to redact">
                    {doc.participants.map((p) => {
                      const on = redactParticipants.includes(p.id);
                      return (
                        <button key={p.id} type="button" className="chip" aria-pressed={on} onClick={() => setRedactParticipants(on ? redactParticipants.filter((x) => x !== p.id) : [...redactParticipants, p.id])}>
                          {p.displayName}
                        </button>
                      );
                    })}
                  </div>
                  {redactParticipants.length > 0 ? (
                    <div className="mt-2">
                      <Switch checked={nameParts} onChange={setNameParts} label="Also replace first and last names on their own" description="Catches “Alice” when the participant is “Alice Nakamura”. Short common words that equal a name part are replaced too, so check the preview." />
                    </div>
                  ) : null}
                </div>
                {doc.importSummary.unresolvedDates > 0 && (redactFrom || redactTo) ?
                  <Callout tone="warn" title="Unresolved dates need a separate check">
                    Date-based redaction leaves {doc.importSummary.unresolvedDates} undated or uncertain record(s) unchanged. Review their dates or select those records individually before sharing.
                  </Callout> : null}
                <Switch checked={redactPhones} onChange={setRedactPhones} label="Remove phone numbers" description="Digit patterns of 7 to 15 digits. Dates, times and file-name dates are left alone; long order numbers may be caught." />
                <Switch checked={redactEmails} onChange={setRedactEmails} label="Remove email addresses" />
                <Switch checked={redactSource} onChange={setRedactSource} label="Remove source file names and the title" description="Replaces the archive and chat file names in provenance fields." />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="red-from">
                      Remove text from records on or after
                    </label>
                    <input id="red-from" type="date" className="input" value={redactFrom} onChange={(e) => setRedactFrom(e.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="red-to">
                      …and on or before
                    </label>
                    <input id="red-to" type="date" className="input" value={redactTo} onChange={(e) => setRedactTo(e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span>
                    {redactMessageIds.length} record(s) marked in the reader, {redactAttachments.length} attachment(s) chosen.
                  </span>
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => setAttachmentsOpen(true)}>
                    Choose attachments to remove
                  </button>
                  {redactMessageIds.length > 0 ? (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={clearRedactMessages}>
                      Clear marked records
                    </button>
                  ) : null}
                </div>
                {redacting ? (
                  <div className="space-y-2">
                    <Callout tone="brand" title="Redaction is active">
                      Outputs are generated from a redacted copy. Internal ids are replaced by sequence numbers and the result cannot be reversed from the files. Before anything is downloaded, the generated output is
                      re-read and the download is refused if a protected value is still present.
                    </Callout>
                    <button type="button" className="btn btn-sm btn-outline" onClick={() => setPreviewOpen(true)}>
                      Preview what changes
                    </button>
                  </div>
                ) : null}
              </fieldset>

              <Divider />
              <div className="grid gap-3 sm:grid-cols-2">
                <Segmented
                  label="Appearance"
                  size="sm"
                  value={appearance}
                  options={[
                    { value: "faithful", label: "WhatsApp-faithful" },
                    { value: "modern", label: "Modern" },
                  ]}
                  onChange={setAppearance}
                />
                <Segmented
                  label="Theme"
                  size="sm"
                  value={theme}
                  options={[
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]}
                  onChange={setTheme}
                />
              </div>

              {(format === "svg" || isRaster) && (
                <>
                  <Divider />
                  <label className="label" htmlFor="preset">
                    Page size
                  </label>
                  <select id="preset" className="select" value={preset} onChange={(e) => setPreset(e.target.value)}>
                    {PAGE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.width}×{p.height}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {isRaster && (
                <div className="mt-3">
                  <label className="label" htmlFor="scale">
                    Output scale — {scale}× ({Math.round(pagePreset.width * scale)}×{Math.round(pagePreset.height * scale)} px per page)
                  </label>
                  <input
                    id="scale"
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={scale}
                    onChange={(e) => setScale(Number(e.target.value))}
                    className="w-full accent-[var(--brand)]"
                  />
                  <p className="hint mt-1">Higher scale means sharper text and much larger files. PDF uses at most 2× to stay openable.</p>
                </div>
              )}
            </section>

            <section className="card p-4">
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" disabled={busy !== null || !feasibility.ok} onClick={() => void generate()}>
                  <IconDownload size={16} /> {busy === "generate" ? "Generating…" : `Generate ${format.toUpperCase()}`}
                </button>
                {(format === "svg" || isRaster) && (
                  <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void runPreview()}>
                    <IconLayers size={16} /> {busy === "preview" ? "Rendering…" : "Preview layout"}
                  </button>
                )}
                {busy ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      cancelRef.current = true;
                    }}
                  >
                    <IconClose size={16} /> Cancel
                  </button>
                ) : null}
              </div>
              {progress ? (
                <div className="mt-3">
                  <Progress value={progress.value} label={progress.label} />
                </div>
              ) : null}
              {error ? (
                <div className="mt-3">
                  <Callout tone="danger" icon={<IconAlert size={20} />} title="Export did not complete">
                    {error}
                  </Callout>
                </div>
              ) : null}
              {result ? (
                <div className="mt-3">
                  <Callout tone="ok" icon={<IconCheck size={20} />} title="Done">
                    {result}
                  </Callout>
                </div>
              ) : null}
              <p className="mt-3 text-[12px] leading-snug text-[var(--text-3)]">
                Output is built by a dedicated layout renderer, not a screenshot of the visible screen. Long conversations are paginated; messages
                taller than a page are split with a “continued” marker instead of being dropped.
              </p>
            </section>
          </div>

          {/* ------------------------------------------------------- preview */}
          <div className="space-y-3 lg:sticky lg:top-3 lg:self-start">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
                <span className="text-[14px] font-semibold">Layout preview</span>
                {pages ? (
                  <span className="flex items-center gap-2 text-[12px] tabular-nums text-[var(--text-3)]">
                    <button type="button" className="btn btn-sm btn-ghost" disabled={previewIndex === 0} onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}>
                      Prev
                    </button>
                    page {previewIndex + 1}/{pages.length}
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={previewIndex >= pages.length - 1}
                      onClick={() => setPreviewIndex((i) => Math.min(pages.length - 1, i + 1))}
                    >
                      Next
                    </button>
                  </span>
                ) : (
                  <span className="text-[12px] text-[var(--text-3)]">not rendered yet</span>
                )}
              </div>
              <div className="bg-[var(--bg-tint)] p-3">
                {previewPage ? (
                  <SvgPreview page={previewPage} />
                ) : (
                  <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--line-strong)] px-4 text-center">
                    <IconLayers size={20} />
                    <p className="text-[14px] font-semibold">Render a preview</p>
                    <p className="max-w-[38ch] text-[12px] leading-snug text-[var(--text-3)]">
                      The preview is produced by the same renderer that writes the file, so what you see is what gets exported.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="card p-4">
              <span className="label">What will be written</span>
              <ul className="space-y-1.5 text-[12px] leading-snug text-[var(--text-2)]">
                {summary.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                <li>
                  Format: {FORMAT_INFO.find((f) => f.id === format)?.label} — {FORMAT_INFO.find((f) => f.id === format)?.note}
                </li>
                <li>
                  Appearance: {appearance} · theme: {theme}
                  {isRaster ? ` · scale ${scale}×` : ""}
                </li>
                <li>Missing attachments: listed with their status, never substituted</li>
              </ul>
              {!feasibility.ok ? (
                <div className="mt-3">
                  <Callout tone="warn" title="This selection is too large for this format">
                    {feasibility.reason}
                  </Callout>
                </div>
              ) : null}
              {format === "pdf" ? (
                <p className="hint mt-3">
                  PDF pages are images rasterized from the SVG layout, so the text is not selectable or searchable in this build. For selectable text use TXT, HTML or CSV; SVG keeps vector text.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <Sheet open={previewOpen} onClose={() => setPreviewOpen(false)} title="Redaction preview" description="Shown only on this screen. The Before column is never written to any export." size="lg">
        {redactionPreview ? (
          <div className="space-y-3">
            <p className="text-[12px] text-[var(--text-2)]">
              {redactionPreview.changedRecords.toLocaleString()} of {doc.messages.length.toLocaleString()} records change. {redactionPreview.summary.nameReplacements} name, {redactionPreview.summary.phoneReplacements} phone, {redactionPreview.summary.emailReplacements} email
              replacement(s) across all fields, {redactionPreview.summary.bodiesRemoved} text removal(s), {redactionPreview.summary.attachmentsRemoved} attachment removal(s). Showing the first {redactionPreview.items.length}.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[12px]">
                <caption className="sr-only">Records that change, before and after redaction</caption>
                <thead>
                  <tr className="text-[var(--text-3)]">
                    <th scope="col" className="py-1 pr-2 font-semibold">#</th>
                    <th scope="col" className="py-1 pr-2 font-semibold">Before</th>
                    <th scope="col" className="py-1 font-semibold">After</th>
                  </tr>
                </thead>
                <tbody>
                  {redactionPreview.items.map((item) => (
                    <tr key={item.sequence} className="border-t border-[var(--line)] align-top">
                      <th scope="row" className="py-1.5 pr-2 font-normal tabular-nums">{item.sequence}</th>
                      <td className="py-1.5 pr-2">
                        <div className="font-semibold">{item.before.sender ?? "system"}</div>
                        <div className="whitespace-pre-wrap break-words">{item.before.body.slice(0, 240)}</div>
                        {item.before.attachments.length > 0 ? <div className="text-[var(--text-3)]">{item.before.attachments.join(", ")}</div> : null}
                      </td>
                      <td className="py-1.5">
                        <div className="font-semibold">{item.after.sender ?? "system"}</div>
                        <div className="whitespace-pre-wrap break-words">{item.after.body.slice(0, 240)}</div>
                        {item.after.attachments.length > 0 ? <div className="text-[var(--text-3)]">{item.after.attachments.join(", ")}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={attachmentsOpen} onClose={() => setAttachmentsOpen(false)} title="Attachments to remove" description="Removed attachments lose their name, path and bytes in the output.">
        <div className="space-y-3">
          <label className="label" htmlFor="att-filter">
            Filter by file name
          </label>
          <input id="att-filter" type="search" className="input" value={attachmentFilter} onChange={(e) => setAttachmentFilter(e.target.value)} />
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
            {attachmentChoices.map((a) => {
              const on = redactAttachments.includes(a.id);
              return (
                <li key={a.id}>
                  <label className="flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[12px] hover:bg-[var(--surface-2)]">
                    <input type="checkbox" checked={on} onChange={() => setRedactAttachments(on ? redactAttachments.filter((x) => x !== a.id) : [...redactAttachments, a.id])} />
                    <span className="min-w-0 flex-1 truncate">{a.name}</span>
                    <span className="tag tag-muted">{a.category}</span>
                    <span className="tabular-nums text-[var(--text-3)]">#{a.sequence}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {attachmentChoices.length >= 300 ? <p className="hint">Showing the first 300 matches. Filter to narrow the list.</p> : null}
        </div>
      </Sheet>
    </div>
  );
}
