import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import { DEFAULT_EXPORT_OPTIONS, FORMAT_INFO, MEDIA_CATEGORIES, PAGE_PRESETS, exportFeasibility, type ExportFormat, type ExportOptions, type SelectionMode } from "@/core/export/options";
import { toCsv } from "@/core/export/csv";
import type { AttachmentCategory } from "@/core/types";
import { buildExportSummary, exportFileName, registerEntryLookup, selectMessages, toJson, toTxt, toHtml } from "@/core/export/serialize";
import { renderSvgPages } from "@/core/export/svg";
import { buildZipBundle, downloadBlob, renderPdf, svgToPng } from "@/core/export/raster";
import { IconAlert, IconArrowLeft, IconCheck, IconClose, IconDownload, IconDoc, IconLayers } from "@/components/icons";
import { Callout, Divider, Progress, Segmented, Switch } from "@/components/ui";

const PREVIEW_CAP = 400;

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
      className="mx-auto flex overflow-hidden rounded-[6px] border border-[var(--line)] bg-white shadow-[var(--shadow-2)]"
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

  const messages = useMemo(() => (doc ? selectMessages(doc, options) : []), [doc, options]);
  const previewMessages = useMemo(() => messages.slice(0, PREVIEW_CAP), [messages]);
  const isRaster = format === "png" || format === "pdf";
  const summary = useMemo(() => (doc ? buildExportSummary(doc, messages, options) : []), [doc, messages, options]);
  const feasibility = exportFeasibility(format, messages.length);

  const buildPages = async (list = messages) =>
    renderSvgPages({
      doc: doc!,
      messages: list,
      options,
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

  const generate = async () => {
    if (!doc) return;
    cancelRef.current = false;
    setBusy("generate");
    setError(null);
    setResult(null);
    try {
      if (messages.length === 0) throw new Error("The current selection contains no records. Widen the range or clear the participant filter.");
      const feasible = exportFeasibility(format, messages.length);
      if (!feasible.ok) throw new Error(feasible.reason);

      if (format === "txt") {
        setProgress({ label: "Serializing transcript", value: 0.5 });
        const text = toTxt(doc, messages, options);
        downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), exportFileName(doc, "txt", options));
        setResult(`TXT written: ${messages.length.toLocaleString()} records, ${formatBytes(new Blob([text]).size)}.`);
      } else if (format === "json") {
        setProgress({ label: "Serializing normalized data", value: 0.5 });
        const text = toJson(doc, messages, options);
        downloadBlob(new Blob([text], { type: "application/json;charset=utf-8" }), exportFileName(doc, "json", options));
        setResult(`JSON written with schema v1: ${messages.length.toLocaleString()} records, ${formatBytes(new Blob([text]).size)}.`);
      } else if (format === "csv") {
        setProgress({ label: "Serializing table", value: 0.5 });
        const text = toCsv(doc, messages, { mediaCategories: categories });
        downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), exportFileName(doc, "csv", options));
        setResult(`CSV written: ${messages.length.toLocaleString()} rows, ${formatBytes(new Blob([text]).size)}. UTF-8 with BOM. Cells that start with = + - or @ are prefixed with ' so spreadsheets read them as text.`);
      } else if (format === "html") {
        setProgress({ label: "Rendering self-contained HTML", value: null });
        const rendered = await toHtml(doc, messages, options, (done, total) =>
          setProgress({ label: `Rendering record ${done.toLocaleString()} of ${total.toLocaleString()}`, value: total > 0 ? done / total : null }),
        );
        const blob = new Blob([rendered.html], { type: "text/html;charset=utf-8" });
        downloadBlob(blob, exportFileName(doc, "html", options));
        setResult(
          `HTML written (${formatBytes(blob.size)}): ${rendered.embeddedMedia.toLocaleString()} media embedded as data URIs, ${rendered.skippedMedia.length.toLocaleString()} skipped.`,
        );
      } else if (format === "svg" || format === "png" || format === "pdf") {
        const rendered = await buildPages();
        setPages(rendered.pages);
        if (format === "svg") {
          if (rendered.pages.length === 1) {
            const blob = new Blob([rendered.pages[0].svg], { type: "image/svg+xml;charset=utf-8" });
            downloadBlob(blob, exportFileName(doc, "svg", options));
            setResult(`SVG written: 1 page, ${formatBytes(blob.size)}. Text stays vector; photos remain raster.`);
          } else {
            const zip = new JSZip();
            rendered.pages.forEach((page, i) => zip.file(`${exportFileName(doc, "svg", options).replace(/\.svg$/, "")}-page-${String(i + 1).padStart(3, "0")}.svg`, page.svg));
            const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
            downloadBlob(blob, exportFileName(doc, "zip", options).replace(/\.zip$/, "-svg-pages.zip"));
            setResult(`SVG written: ${rendered.pages.length.toLocaleString()} pages bundled into a ZIP (${formatBytes(blob.size)}).`);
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
            downloadBlob(single, exportFileName(doc, "png", options));
            setResult(`PNG written at ${scale}× scale: ${formatBytes(single.size)}. Raster output cannot be zoomed infinitely; use SVG for vector text.`);
          } else {
            const blob = await zip.generateAsync({ type: "blob" });
            downloadBlob(blob, exportFileName(doc, "zip", options).replace(/\.zip$/, "-png-pages.zip"));
            setResult(`PNG written: ${rendered.pages.length.toLocaleString()} pages at ${scale}× scale, bundled into a ZIP (${formatBytes(blob.size)}).`);
          }
        } else {
          setProgress({ label: "Encoding PDF pages", value: 0.1 });
          const blob = await renderPdf(rendered.pages, Math.min(scale, 2));
          downloadBlob(blob, exportFileName(doc, "pdf", options));
          setResult(
            `PDF written: ${rendered.pages.length.toLocaleString()} page(s), ${formatBytes(blob.size)}. Pages are rasterized from the SVG layout, so text is not selectable in this build.`,
          );
        }
      } else {
        setProgress({ label: "Collecting original media", value: null });
        const bundle = await buildZipBundle({
          doc,
          messages,
          options,
          entriesById,
          shouldCancel: () => cancelRef.current,
          onProgress: (done, total, label) => setProgress({ label, value: total > 0 ? done / total : null }),
        });
        downloadBlob(bundle.blob, exportFileName(doc, "zip", options));
        setResult(
          `ZIP bundle written (${formatBytes(bundle.blob.size)}): transcript, JSON, HTML, manifest and ${bundle.mediaIncluded.toLocaleString()} original media file(s) copied unmodified. ${bundle.mediaSkipped.length.toLocaleString()} skipped.`,
        );
      }
      setToast({ text: "Export downloaded to this device", tone: "ok" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/cancel/i.test(message) ? "Export cancelled. Nothing was downloaded and no temporary file was kept." : message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconDoc size={26} />
        <h1 className="mt-3 text-[19px]">Nothing to export yet</h1>
        <p className="mt-2 text-[13.4px] text-[var(--text-3)]">Import an export first, then choose a format here.</p>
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
        <div className="mx-auto flex max-w-[1080px] items-center gap-2 px-3 py-2.5">
          <button type="button" className="icon-btn" onClick={() => setScreen("conversation")} aria-label="Back to conversation">
            <IconArrowLeft />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Export
            </h1>
            <p className="truncate text-[11.8px] text-[var(--text-3)]">
              {messages.length.toLocaleString()} of {doc.messages.length.toLocaleString()} records selected · generated on this device
            </p>
          </div>
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1080px] gap-5 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
                    <span className="mt-1 block text-[11.8px] leading-snug text-[var(--text-3)]">{item.note}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="card p-4">
              <Segmented
                label="Range"
                value={rangeMode}
                options={[
                  { value: "all", label: "Everything" },
                  { value: "date-range", label: "Dates" },
                  { value: "participants", label: "People" },
                  { value: "selected", label: `Selected (${selectedIds.length})` },
                ]}
                onChange={(value) => setRangeMode(value)}
              />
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
                  <IconDownload size={17} /> {busy === "generate" ? "Generating…" : `Generate ${format.toUpperCase()}`}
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
                  <Callout tone="danger" icon={<IconAlert size={18} />} title="Export did not complete">
                    {error}
                  </Callout>
                </div>
              ) : null}
              {result ? (
                <div className="mt-3">
                  <Callout tone="ok" icon={<IconCheck size={18} />} title="Done">
                    {result}
                  </Callout>
                </div>
              ) : null}
              <p className="mt-3 text-[12.2px] leading-snug text-[var(--text-3)]">
                Output is built by a dedicated layout renderer, not a screenshot of the visible screen. Long conversations are paginated; messages
                taller than a page are split with a “continued” marker instead of being dropped.
              </p>
            </section>
          </div>

          {/* ------------------------------------------------------- preview */}
          <div className="space-y-3 lg:sticky lg:top-3 lg:self-start">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
                <span className="text-[13.4px] font-semibold">Layout preview</span>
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
                    <IconLayers size={22} />
                    <p className="text-[13px] font-semibold">Render a preview</p>
                    <p className="max-w-[38ch] text-[12.2px] leading-snug text-[var(--text-3)]">
                      The preview is produced by the same renderer that writes the file, so what you see is what gets exported.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="card p-4">
              <span className="label">What will be written</span>
              <ul className="space-y-1.5 text-[12.8px] leading-snug text-[var(--text-2)]">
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
    </div>
  );
}
