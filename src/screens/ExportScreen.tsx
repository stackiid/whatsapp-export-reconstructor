import { Choice } from "@/components/Choice";
import { useLayoutEffect } from "react";
import type { PrintData } from "@/core/export/print";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExportReview, PrintReview, RecordReview, type ExportPart } from "./ExportReview";
import { generateOutput } from "@/core/export/output";
import { marksFor } from "@/core/marks";
import { byConversation } from "@/core/workspace";
import type { SvgRenderResult } from "@/core/export/svg";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import {
  DEFAULT_EXPORT_OPTIONS,
  FORMAT_INFO,
  MEDIA_CATEGORIES,
  PAGE_PRESETS,
  exportFeasibility,
  type ExportFormat,
  type ExportOptions,
  type SelectionMode,
} from "@/core/export/options";

import type { AttachmentCategory } from "@/core/types";
import { buildExportSummary, registerEntryLookup } from "@/core/export/serialize";
import { prepareExport } from "@/core/export/prepare";
import { EMPTY_RULES, rulesActive, REDACTED_SOURCE, type RedactionRules } from "@/core/redaction";
import { renderSvgPages } from "@/core/export/svg";
import { downloadBlob } from "@/core/export/raster";
import {
  IconPhone,
  IconDesktop,
  IconAlert,
  IconArrowLeft,
  IconCheck,
  IconClose,
  IconDownload,
  IconDoc,
  IconLayers,
} from "@/components/icons";
import { Callout, Divider, Progress, Segmented, Sheet, Spinner, Switch } from "@/components/ui";

function describeRules(r: RedactionRules, participantTotal: number): string[] {
  const out: string[] = [];
  if (r.participantIds.length > 0)
    out.push(
      `participant names replaced (${r.participantIds.length} of ${participantTotal} participants${r.includeNameParts ? ", including name parts" : ""})`,
    );
  if (r.phoneNumbers) out.push("phone numbers removed");
  if (r.emailAddresses) out.push("email addresses removed");
  if (r.messageIds.length > 0) out.push(`text removal enabled for ${r.messageIds.length} marked record(s)`);
  if (r.dateRange) out.push("text removed from records inside a chosen date range");
  if (r.attachmentIds.length > 0) out.push(`${r.attachmentIds.length} attachment(s) marked for removal`);
  if (r.sourceFileNames) out.push("source file names removed");
  if (r.customPhrases?.length) out.push(r.customPhrases.length + " custom phrase rule(s)");
  if (r.hideAttachmentNames) out.push("attachment names replaced");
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
      {url ? (
        <img
          src={url}
          alt={`Export layout preview, page showing ${page.width} by ${page.height} units`}
          className="h-full w-full object-contain"
        />
      ) : null}
    </div>
  );
}

export default function ExportScreen() {
  const doc = useActiveDoc();
  const entriesById = useApp((s) => s.entriesById);
  const setScreen = useApp((s) => s.setScreen);
  const appTheme = useApp((s) => s.theme);
  const exportPane = useRef<HTMLDivElement>(null);
  const sourceId = useApp((s) => (s.screen === "export" ? s.activeConversationId : null));
  useLayoutEffect(() => {
    const node = exportPane.current;
    if (!sourceId || !node) return;
    node.scrollTop = useApp.getState().exportScroll[sourceId] ?? 0;
    return () => {
      useApp.setState((s) =>
        s.indexes[sourceId] ? { exportScroll: { ...s.exportScroll, [sourceId]: node.scrollTop } } : {},
      );
    };
  }, [sourceId]);
  const appAppearance = useApp((s) => (s.appearance === "modern" ? "modern" : "faithful"));
  const meId = useApp((s) => s.meId);
  const selectedIds = useApp((s) => s.selectedIds);
  const conversations = useApp((s) => s.conversations);
  const choices = useApp((s) => s.choices);
  const marks = useApp((s) => s.marks);
  const hits = useApp((s) => s.searchView.result?.hits);
  const matchIds = useMemo(() => byConversation(hits ?? []), [hits]);
  const [additional, addChats] = useState<string[]>([]);
  const multi = additional.length > 0;
  const [month, setMonth] = useState("");
  const chats = useMemo(
    () => (doc ? [doc, ...conversations.filter((c) => additional.includes(c.id) && c.id !== doc.id)] : []),
    [doc, conversations, additional],
  );
  const months = useMemo(() => {
    const counts = new Map<string, number>();
    for (const chat of chats)
      for (const m of chat.messages) {
        const key = m.timestampIso?.slice(0, 7) ?? "undated";
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [chats]);
  const activeMonth = months.some(([k]) => k === month) ? month : months[0]?.[0];
  const archives = useApp((s) => s.archives);
  const redactMessageIds = useApp((s) => s.redactMessageIds);
  const clearRedactMessages = useApp((s) => s.clearRedactMessages);

  const [format, setFormat] = useState<ExportFormat>("svg");
  const [rangeMode, setRangeMode] = useState<SelectionMode>(
    useApp.getState().selectedIds.length > 0 && useApp.getState().screen === "export" ? "selected" : "all",
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [includeMedia, setIncludeMedia] = useState(() => !useApp.getState().redaction.sharing);
  const [includeSystem, setIncludeSystem] = useState(true);
  const [title, setTitle] = useState("");
  const [header, setHeader] = useState("");
  const [includePreviews, setIncludePreviews] = useState(false);
  const [pageNumbers, setPageNumbers] = useState(true);
  const [categories, setCategories] = useState<AttachmentCategory[]>([]);
  const {
    phrases,
    sharing,
    redactParticipants,
    nameParts,
    redactPhones,
    redactEmails,
    redactSource,
    redactFrom,
    redactTo,
    redactAttachments,
  } = useApp((s) => s.redaction);
  const setRedaction = useApp((s) => s.setRedaction);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [attachmentFilter, setAttachmentFilter] = useState("");
  const [visibleAttachments, setVisibleAttachments] = useState(100);
  const [scale, setScale] = useState(2);
  const [preset, setPreset] = useState("a4");
  const [appearance, setAppearance] = useState<"faithful" | "modern">(appAppearance);
  const [theme, setTheme] = useState<"light" | "dark">(appTheme);

  const [busy, setBusy] = useState<"preview" | "generate" | null>(null);
  const [progress, setProgress] = useState<{ label: string; value: number | null } | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const [printable, setPrintable] = useState<PrintData | null>(null);
  const [fileReport, setReport] = useState("");
  const [layout, setLayout] = useState<SvgRenderResult | null>(null);
  const pages = layout?.pages;
  const supportsMedia = !multi && ["zip", "documentation", "svg", "png", "pdf", "html"].includes(format);
  function share() {
    if (!doc) return;
    setIncludeMedia(false);
    setIncludePreviews(false);
    setTitle("");
    setHeader("");
    setCategories([]);
    setRedaction({
      sharing: true,
      redactParticipants: doc.participants.map((p) => p.id),
      nameParts: true,
      redactEmails: true,
      redactPhones: true,
      redactSource: true,
    });
    if (!multi) setFormat("html");
  }

  useEffect(() => {
    registerEntryLookup((id) => entriesById.get(id) ?? null);
    return () => registerEntryLookup(() => null);
  }, [entriesById]);

  useEffect(() => setAppearance(appAppearance), [appAppearance]);
  useEffect(() => setTheme(appTheme), [appTheme]);

  const pagePreset = PAGE_PRESETS.find((p) => p.id === preset) ?? PAGE_PRESETS[0];

  const options: ExportOptions = useMemo(
    () => ({
      ...DEFAULT_EXPORT_OPTIONS,
      selection: {
        mode: rangeMode,
        month: activeMonth,
        dateFrom: dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : undefined,
        dateTo: dateTo ? Date.parse(`${dateTo}T23:59:59Z`) : undefined,
        participantIds,
        messageIds: selectedIds,
      },
      includeMedia: supportsMedia && includeMedia,
      snapshotMedia: includePreviews && appearance === "faithful" && supportsMedia && includeMedia,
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
    [
      supportsMedia,
      activeMonth,
      rangeMode,
      dateFrom,
      dateTo,
      participantIds,
      includeMedia,
      includePreviews,
      categories,
      includeSystem,
      title,
      header,
      pageNumbers,
      appearance,
      theme,
      scale,
      pagePreset,
      selectedIds,
      meId,
    ],
  );

  const rules = useMemo<RedactionRules>(
    () => ({
      ...EMPTY_RULES,
      hideAttachmentNames: sharing,
      customPhrases: phrases
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean),
      participantIds: redactParticipants,
      includeNameParts: nameParts,
      phoneNumbers: redactPhones,
      emailAddresses: redactEmails,
      messageIds: redactMessageIds,
      dateRange:
        redactFrom || redactTo
          ? {
              fromMs: redactFrom ? Date.parse(`${redactFrom}T00:00:00Z`) : undefined,
              toMs: redactTo ? Date.parse(`${redactTo}T23:59:59Z`) : undefined,
            }
          : undefined,
      attachmentIds: redactAttachments,
      sourceFileNames: redactSource,
    }),
    [
      sharing,
      phrases,
      redactParticipants,
      nameParts,
      redactPhones,
      redactEmails,
      redactMessageIds,
      redactFrom,
      redactTo,
      redactAttachments,
      redactSource,
    ],
  );
  const redacting = rulesActive(rules);
  const parts = useMemo<ExportPart[]>(
    () =>
      chats.map((source, i) => {
        const local = choices[source.id];
        const saved = local?.redaction;
        const tagged = marksFor(marks, source.id);
        const ids =
          rangeMode === "matches"
            ? (matchIds.get(source.id) ?? [])
            : rangeMode === "marked"
              ? [...new Set([...tagged.pins, ...tagged.favorites, ...tagged.bookmarks])]
              : i === 0
                ? selectedIds
                : (local?.selectedIds ?? []);
        const common = sharing || saved?.sharing;
        const other: RedactionRules = {
          ...EMPTY_RULES,
          participantIds: common ? source.participants.map((p) => p.id) : (saved?.redactParticipants ?? []),
          includeNameParts: common || saved?.nameParts !== false,
          phoneNumbers: common || !!saved?.redactPhones,
          emailAddresses: common || !!saved?.redactEmails,
          sourceFileNames: common || !!saved?.redactSource,
          messageIds: local?.redactMessageIds ?? [],
          attachmentIds: saved?.redactAttachments ?? [],
          dateRange:
            saved?.redactFrom || saved?.redactTo
              ? {
                  fromMs: saved.redactFrom ? Date.parse(saved.redactFrom + "T00:00:00Z") : undefined,
                  toMs: saved.redactTo ? Date.parse(saved.redactTo + "T23:59:59Z") : undefined,
                }
              : undefined,
          hideAttachmentNames: common,
          customPhrases: [...(saved?.phrases ?? "").split("\n"), ...(rules.customPhrases ?? [])]
            .map((x) => x.trim())
            .filter(Boolean),
        };
        const opt = {
          ...options,
          selection: { ...options.selection, messageIds: ids },
          meId: i === 0 ? meId : local?.meId,
          title: multi || format === "csv" ? "" : options.title,
          header: multi || format === "csv" ? "" : options.header,
        };
        return { ...prepareExport(source, opt, i === 0 ? rules : other), source };
      }),
    [chats, choices, marks, rangeMode, matchIds, selectedIds, sharing, rules, options, meId, multi, format],
  );
  const prepared = parts[0];
  const outDoc = prepared?.doc ?? doc;
  const outOptions = prepared?.options ?? options;
  const messages = prepared?.messages ?? [];
  const count = parts.reduce((sum, p) => sum + p.messages.length, 0);
  const summary = useMemo(
    () => (prepared ? buildExportSummary(prepared.doc, prepared.messages, prepared.options) : []),
    [prepared],
  );
  const isRaster = format === "png" || format === "pdf";
  const feasibility = exportFeasibility(format, count);
  const empty = parts.some((p) => !p.messages.length);
  const invalidDates = chats.some((c, i) => {
    const state = i === 0 ? { redactFrom, redactTo } : choices[c.id]?.redaction;
    return state?.redactFrom && state.redactTo && state.redactFrom > state.redactTo;
  });
  const disabled = busy !== null || !feasibility.ok || empty || invalidDates;
  useEffect(() => {
    setLayout(null);
    setResult(null);
    setError(null);
    setReport("");
    setPrintable(null);
    setPreviewIndex(0);
    return () => {
      cancelRef.current = true;
    };
  }, [parts, format]);
  const attachmentChoices = useMemo(() => {
    if (!attachmentsOpen || !doc) return [];
    const needle = attachmentFilter.trim().toLowerCase();
    const out: { id: string; name: string; category: string; sequence: number }[] = [];
    for (const m of doc.messages)
      for (const a of m.attachments) {
        const name = a.filename ?? "(unnamed)";
        if (needle && !name.toLowerCase().includes(needle)) continue;
        out.push({ id: a.id, name, category: a.category, sequence: m.sequence + 1 });
      }
    return out;
  }, [attachmentsOpen, doc, attachmentFilter]);

  const buildPages = async () => {
    if (layout) return layout;
    const built = await renderSvgPages({
      doc: outDoc!,
      messages,
      options: outOptions,
      entriesById,
      shouldCancel: () => cancelRef.current,
      onProgress: (page, done, total) => {
        if (done % 25 === 0)
          setProgress({
            label: "Laying out page " + page + " · record " + done.toLocaleString() + " of " + total.toLocaleString(),
            value: done / total,
          });
      },
    });
    if (cancelRef.current) throw new Error("Export cancelled");
    setLayout(built);
    setPreviewIndex(0);
    return built;
  };
  const run = async (mode: "preview" | "generate") => {
    if (!doc || !prepared || !outDoc || disabled) return;
    cancelRef.current = false;
    setBusy(mode);
    setError(null);
    setResult(null);
    setReport("");
    setPrintable(null);
    setProgress({ label: "Preparing the selection", value: null });
    try {
      if (mode === "preview") {
        const rendered = await buildPages();
        setResult(
          rendered.pages.length.toLocaleString() +
            (rendered.pages.length === 1 ? " page · " : " pages · ") +
            count.toLocaleString() +
            (count === 1 ? " record · " : " records · ") +
            rendered.embeddedMedia.toLocaleString() +
            (rendered.embeddedMedia === 1 ? " photo or sticker embedded." : " photos or stickers embedded."),
        );
        return;
      }
      const record = archives.find((a) => a.conversationIds.includes(doc.id));
      const file = await generateOutput({
        format,
        parts,
        entries: entriesById,
        provenance: {
          archiveName: redactSource
            ? REDACTED_SOURCE
            : redacting
              ? outDoc.importSummary.sourceFileName
              : (record?.fileName ?? outDoc.importSummary.sourceFileName),
          archiveSha256: sharing ? undefined : record?.sha256,
          archiveSha256Unavailable: sharing
            ? "Source checksum withheld for sharing."
            : record?.sha256
              ? undefined
              : "The archive hash was not calculated for this session.",
          importedAt: record?.importedAt,
          sourceFilePath: outDoc.importSummary.sourceFilePath,
          parser: record?.report?.inspection?.parser ?? { id: "whatsapp", version: "unknown" },
          importDiagnostics: outDoc.importSummary.diagnostics,
        },
        ruleLabels: describeRules(rules, doc.participants.length),
        layout: buildPages,
        progress: (label, value) => setProgress({ label, value: value ?? null }),
        stop: () => cancelRef.current || useApp.getState().screen !== "export",
      });
      if (cancelRef.current || useApp.getState().screen !== "export") throw new Error("Export cancelled");
      if ("print" in file) {
        setPrintable(file.print);
        return;
      }
      downloadBlob(file.blob, file.name);
      setReport(file.report);
      setResult(
        file.name +
          " · " +
          formatBytes(file.blob.size) +
          " · " +
          file.summary +
          (file.manifestHash ? " Manifest SHA-256 " + file.manifestHash : ""),
      );
    } catch (err) {
      setError(
        cancelRef.current
          ? "Export cancelled. Nothing was downloaded."
          : err instanceof Error
            ? err.message
            : "Export failed. Try a smaller range.",
      );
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
          <button
            type="button"
            className="icon-btn"
            onClick={() => setScreen("conversation")}
            aria-label="Back to conversation"
          >
            <IconArrowLeft />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Export
            </h1>
            <p className="truncate text-[12px] text-[var(--text-3)]">
              {count.toLocaleString()} of {chats.reduce((n, c) => n + c.messages.length, 0).toLocaleString()} records
              selected · generated on this device
            </p>
          </div>
          <button
            className="btn btn-sm btn-outline"
            onClick={() => {
              reviewRef.current?.scrollIntoView({ block: "start" });
              reviewRef.current?.focus({ preventScroll: true });
            }}
          >
            Review
          </button>
        </div>
      </header>

      <div ref={exportPane} data-export-scroll="" className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1120px] gap-5 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* ------------------------------------------------------ controls */}
          <div className="min-w-0 space-y-4">
            <fieldset className="min-w-0 space-y-4" disabled={!!busy}>
              <section className="card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-base">Sharing options</strong>
                  <button className="btn btn-primary" type="button" onClick={share}>
                    Share a redacted copy
                  </button>
                </div>
                <p className="hint">
                  Start with names, phone numbers, email addresses and file names hidden. Original media stays out by
                  default. Check your copy before sharing.
                </p>
                {sharing && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm text-[var(--brand-ink)]">Sharing preset applied</strong>
                    <button
                      className="btn btn-sm btn-outline"
                      onClick={() => {
                        setRedaction({
                          sharing: false,
                          redactParticipants: [],
                          redactEmails: false,
                          redactPhones: false,
                          redactSource: false,
                        });
                      }}
                    >
                      Turn off preset
                    </button>
                  </div>
                )}
                {conversations.length > 1 && (
                  <fieldset className="min-w-0">
                    <legend className="label">Include other chats in a ZIP</legend>
                    <p className="hint wrap-anywhere">Current chat · {doc.title}</p>
                    {conversations
                      .filter((c) => c.id !== doc.id)
                      .map((c) => (
                        <label className="flex min-h-11 items-center gap-3 text-sm wrap-anywhere" key={c.id}>
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0"
                            checked={additional.includes(c.id)}
                            onChange={(e) => {
                              addChats(
                                e.target.checked ? [...additional, c.id] : additional.filter((id) => id !== c.id),
                              );
                              setFormat("zip");
                              if (rangeMode === "participants") setRangeMode("all");
                            }}
                          />{" "}
                          {c.title} · {c.messages.length.toLocaleString()} records
                        </label>
                      ))}
                    {multi && (
                      <p className="hint">
                        Each chat keeps its own redaction rules. The sharing preset and custom phrases also apply to
                        the other chats. Review each chat before saving.
                      </p>
                    )}
                  </fieldset>
                )}
              </section>
              <section className="card p-4">
                {multi ? <p className="hint mb-3">Choose one conversation to enable Phone screenshot and Web screenshot. Multiple chats export together as a ZIP.</p> : (
                  <div className="capture-presets">
                    <h2 className="font-semibold">Chat screenshot</h2>
                    <p className="hint">Save the selected messages as HD images. Longer chats split into pages.</p>
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      {PAGE_PRESETS.filter((p) => p.id === "phone" || p.id === "web").map((p) => (
                        <button
                          type="button"
                          className="capture-choice"
                          key={p.id}
                          aria-pressed={
                            format === "png" && appearance === "faithful" && preset === p.id && scale === 3
                          }
                          onClick={() => {
                            setPreset(p.id);
                            setFormat("png");
                            setAppearance("faithful");
                            setScale(3);
                            setTheme(appTheme);
                          }}
                        >
                          {p.id === "phone" ? <IconPhone size={20} /> : <IconDesktop size={20} />}
                          <span>
                            <strong>{p.id === "phone" ? "Phone" : "Web"} screenshot</strong>
                            <small>
                              {p.width * 3} × {p.height * 3} px
                            </small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <span className="label">Format</span>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {FORMAT_INFO.filter((f) => !multi || f.id === "zip").map((item) => (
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
                      <span className="mt-1 block text-[12px] leading-snug text-[var(--text-3)]">
                        {multi ? "Separate TXT and JSON transcripts, file list and checksums. No media." : item.note}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="card p-4">
                <fieldset className="min-w-0">
                  <legend className="label">Range</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["all", "All records"],
                        ["date-range", "Dates"],
                        ["month", "By month"],
                        ["participants", "People"],
                        ["marked", "Marked"],
                        [
                          "selected",
                          "Selected (" +
                            chats.reduce((n, c) => n + (choices[c.id]?.selectedIds.length ?? 0), 0) +
                            ")",
                        ],
                        ["matches", "All search results"],
                      ] as const
                    ).map(([mode, label]) =>
                      mode === "participants" && multi ? null : (
                        <button
                          key={mode}
                          type="button"
                          className="chip"
                          aria-pressed={mode === rangeMode}
                          onClick={() => setRangeMode(mode)}
                        >
                          {label}
                        </button>
                      ),
                    )}
                  </div>
                </fieldset>
                {rangeMode === "participants" && (
                  <p className="hint mt-2">Only records attributed to the selected people are included.</p>
                )}
                {rangeMode === "marked" && (
                  <p className="hint mt-2">
                    Includes pins, favorites and bookmarks once each, in the original order.
                  </p>
                )}
                {rangeMode === "matches" && (
                  <p className="hint mt-2">
                    {hits
                      ? "All matches from the last completed search in the chosen chats."
                      : "Complete a search first to include the results."}
                  </p>
                )}
                {rangeMode === "month" && (
                  <div className="mt-3 text-sm">
                    <label htmlFor="export-month">Month to download</label>
                    <Choice
                      id="export-month"
                      label="Month to download"
                      className="mt-1"
                      value={activeMonth}
                      onChange={setMonth}
                      options={months.map(([key, n]) => ({
                        value: key,
                        label:
                          (key === "undated" ? "Undated or uncertain" : key) +
                          " · " +
                          n.toLocaleString() +
                          " records",
                      }))}
                    />
                    <span className="hint mt-1 block">
                      Download one month at a time to reduce memory use. Uncertain and undated records have their own
                      group. Counts here precede the system event filter.
                    </span>
                  </div>
                )}
                {doc.historyScope === "partial" ? (
                  <p className="hint">Partial history · only imported records are available.</p>
                ) : null}
                {rangeMode === "date-range" && doc.importSummary.unresolvedDates > 0 ? (
                  <p className="hint">
                    {doc.importSummary.unresolvedDates} unresolved timestamp(s) excluded from this date range.
                  </p>
                ) : null}
                {rangeMode === "date-range" ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div>
                      <label className="hint mb-1 block" htmlFor="exp-from">
                        From
                      </label>
                      <input
                        id="exp-from"
                        type="date"
                        className="input"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="hint mb-1 block" htmlFor="exp-to">
                        To
                      </label>
                      <input
                        id="exp-to"
                        type="date"
                        className="input"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                      />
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
                          onClick={() =>
                            setParticipantIds(
                              on ? participantIds.filter((id) => id !== p.id) : [...participantIds, p.id],
                            )
                          }
                        >
                          {p.displayName}
                        </button>
                      );
                    })}
                    {doc.participants.length === 0 ? (
                      <span className="hint">No senders were identified in this export.</span>
                    ) : null}
                  </div>
                ) : null}
                {rangeMode === "selected" && selectedIds.length === 0 ? (
                  <Callout tone="warn" title="No messages selected">
                    Open the conversation, tap <span className="font-semibold">Select messages</span>, choose records,
                    then come back here.
                  </Callout>
                ) : null}

                <Divider />
                <div className="divide-y divide-[var(--line)]">
                  {supportsMedia && (
                    <Switch
                      checked={includeMedia}
                      onChange={setIncludeMedia}
                      label="Include media"
                      description="Include allowed attachments. ZIPs copy original bytes. Page layouts draw supported images."
                    />
                  )}
                  {(format === "svg" || isRaster) && appearance === "faithful" && includeMedia && (
                    <Switch
                      checked={includePreviews}
                      onChange={setIncludePreviews}
                      label="Video frames and voice waveforms"
                      description="Draw local previews when available. Video frames can reveal faces and text. Review them before sharing."
                    />
                  )}
                  <Switch
                    checked={includeSystem}
                    onChange={setIncludeSystem}
                    label="Include system and group events"
                    description="Encryption notices, membership changes, deleted-message markers"
                  />
                  {(format === "svg" || isRaster) && (
                    <Switch
                      checked={pageNumbers}
                      onChange={setPageNumbers}
                      label="Print page numbers"
                      description="Adds “page X of N” to each page of paged layouts"
                    />
                  )}
                </div>

                {includeMedia && supportsMedia ? (
                  <div className="mt-3" role="group" aria-label="Media categories to include">
                    <span className="label">Media categories</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={categories.length === 0}
                        onClick={() => setCategories([])}
                      >
                        All
                      </button>
                      {MEDIA_CATEGORIES.map((c) => {
                        const on = categories.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className="chip"
                            aria-pressed={on}
                            onClick={() =>
                              setCategories(on ? categories.filter((x) => x !== c.id) : [...categories, c.id])
                            }
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="hint mt-1">
                      Applies to embedded and copied media and to attachment columns in CSV. JSON always keeps every
                      attachment reference.
                    </p>
                  </div>
                ) : null}

                <Divider />
                <div hidden={multi || format === "csv"} className="grid gap-3">
                  <div>
                    <label className="label" htmlFor="exp-title">
                      Custom title
                    </label>
                    <input
                      id="exp-title"
                      className="input"
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={doc.title}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="exp-header">
                      Report header (plain text)
                    </label>
                    <textarea
                      id="exp-header"
                      className="input min-h-[64px]"
                      maxLength={600}
                      value={header}
                      onChange={(e) => setHeader(e.target.value)}
                      placeholder="Optional text printed under the title, for example a case or reference note"
                    />
                  </div>
                </div>

                <Divider />
                <fieldset className="space-y-3">
                  <legend className="label">Redaction (optional, applied to a copy)</legend>
                  <p className="hint">
                    You choose every rule. Redaction replaces or removes only what you select and what the patterns
                    find. It will not catch nicknames, misspellings, addresses, text inside images or the content of
                    media files. Review the preview, and keep the original archive private.
                  </p>
                  <label className="block text-sm font-semibold" htmlFor="phrases">
                    Custom phrases to remove
                  </label>
                  <textarea
                    className="input min-h-20"
                    id="phrases"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="One phrase per line"
                    value={phrases}
                    onChange={(e) => setRedaction({ phrases: e.target.value })}
                  />
                  <p className="hint">
                    Matches ignore case and accents. Pictures, voice recordings, file metadata and context can still
                    identify people. The privacy check covers generated text and file names only.
                  </p>
                  {multi && <p className="hint">The individual switches below apply to the current chat.</p>}
                  <div>
                    <span className="label">Replace participant names with “Participant N”</span>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Participants to redact">
                      {doc.participants.map((p) => {
                        const on = redactParticipants.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className="chip"
                            aria-pressed={on}
                            onClick={() =>
                              setRedaction({
                                redactParticipants: on
                                  ? redactParticipants.filter((x) => x !== p.id)
                                  : [...redactParticipants, p.id],
                              })
                            }
                          >
                            {p.displayName}
                          </button>
                        );
                      })}
                    </div>
                    {redactParticipants.length > 0 ? (
                      <div className="mt-2">
                        <Switch
                          checked={nameParts}
                          onChange={(value) => setRedaction({ nameParts: value })}
                          label="Also replace first and last names on their own"
                          description="Catches “Alice” when the participant is “Alice Nakamura”. Short common words that equal a name part are replaced too, so check the preview."
                        />
                      </div>
                    ) : null}
                  </div>
                  {doc.importSummary.unresolvedDates > 0 && (redactFrom || redactTo) ? (
                    <Callout tone="warn" title="Unresolved dates need a separate check">
                      Date-based redaction leaves {doc.importSummary.unresolvedDates} undated or uncertain record(s)
                      unchanged. Review their dates or select those records individually before sharing.
                    </Callout>
                  ) : null}
                  <Switch
                    checked={redactPhones}
                    onChange={(value) => setRedaction({ redactPhones: value })}
                    label="Remove phone numbers"
                    description="Digit patterns of 7 to 15 digits. Dates, times and file-name dates are left alone; long order numbers may be caught."
                  />
                  <Switch
                    checked={redactEmails}
                    onChange={(value) => setRedaction({ redactEmails: value })}
                    label="Remove email addresses"
                  />
                  <Switch
                    checked={redactSource}
                    onChange={(value) => setRedaction({ redactSource: value })}
                    label="Remove source file names and the title"
                    description="Replaces the archive and chat file names in provenance fields."
                  />
                  <div className="grid items-end gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="red-from">
                        Remove text from records on or after
                      </label>
                      <input
                        id="red-from"
                        type="date"
                        className="input"
                        value={redactFrom}
                        onChange={(e) => setRedaction({ redactFrom: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="red-to">
                        …and on or before
                      </label>
                      <input
                        id="red-to"
                        type="date"
                        className="input"
                        value={redactTo}
                        onChange={(e) => setRedaction({ redactTo: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span>
                      {redactMessageIds.length} record(s) marked in the reader, {redactAttachments.length}{" "}
                      attachment(s) chosen.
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
                        The original stays unchanged. A protected value found in the text or a file name blocks the
                        download. Review the result for anything the rules missed.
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
                    <Choice
                      id="preset"
                      label="Page size"
                      value={preset}
                      onChange={setPreset}
                      options={PAGE_PRESETS.map((p) => ({
                        value: p.id,
                        label: p.label + " - " + p.width + "×" + p.height,
                      }))}
                    />
                  </>
                )}

                {isRaster && (
                  <div className="mt-3">
                    <label className="label" htmlFor="scale">
                      Output scale - {scale}× ({Math.round(pagePreset.width * scale)}×
                      {Math.round(pagePreset.height * scale)} px per page)
                    </label>
                    <input
                      id="scale"
                      type="range"
                      min={1}
                      max={4}
                      step={1}
                      value={scale}
                      onChange={(e) => setScale(Number(e.target.value))}
                      className="export-scale"
                      style={{ "--filled": `${((scale - 1) * 100) / 3}%` } as React.CSSProperties}
                    />
                    <p className="hint mt-1">
                      {scale * 96} pixels per inch at print size. Higher scales sharpen text and use more memory.
                      Photos keep their original detail.
                    </p>
                  </div>
                )}
              </section>
            </fieldset>
            <div tabIndex={-1} ref={reviewRef} className="scroll-mt-3 rounded-xl">
              <ExportReview parts={parts} entries={entriesById} format={format} />
            </div>
            <section className="card p-4">
              {empty && (
                <p role="status" className="mb-2 text-sm text-[var(--warn)]">
                  At least one chat has no selected records. Widen the range or remove the empty chat.
                </p>
              )}
              {invalidDates && (
                <p role="alert" className="text-sm">
                  The redaction start date must come before the end date.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={disabled}
                  onClick={() => void run("generate")}
                >
                  {busy === "generate" ? <Spinner size={16} /> : <IconDownload size={16} />}{" "}
                  {busy === "generate"
                    ? "Generating…"
                    : format === "print"
                      ? "Prepare print preview"
                      : format === "pdf"
                        ? "Generate PDF · Image PDF"
                        : `Generate ${format.toUpperCase()}`}
                </button>
                {(format === "svg" || isRaster) && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={disabled}
                    onClick={() => void run("preview")}
                  >
                    {busy === "preview" ? <Spinner size={16} /> : <IconLayers size={16} />}{" "}
                    {busy === "preview" ? "Rendering…" : "Preview layout"}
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
              {printable && <PrintReview data={printable} />}
              {fileReport && (
                <div className="mt-2">
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      downloadBlob(new Blob([fileReport], { type: "application/json" }), "file-report.json")
                    }
                  >
                    Download file report
                  </button>
                  <p className="hint mt-2">
                    Includes the file name, omissions, processing history and SHA-256. A checksum identifies file
                    bytes. It cannot establish who wrote the conversation.
                  </p>
                </div>
              )}
              {result ? (
                <div className="mt-3">
                  <Callout tone="ok" icon={<IconCheck size={20} />} title="Done">
                    <span className="wrap-anywhere">{result}</span>
                  </Callout>
                </div>
              ) : null}
              <p className="hint mt-3">
                For large downloads choose By month above. Each download keeps the original record order.
              </p>
            </section>
          </div>

          {/* ------------------------------------------------------- preview */}
          <div className="space-y-3 lg:sticky lg:top-3 lg:self-start">
            {(isRaster || format === "svg") && (
              <div className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
                  <span className="text-[14px] font-semibold">Layout preview</span>
                  {pages ? (
                    <span className="flex items-center gap-2 text-[12px] tabular-nums text-[var(--text-3)]">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={previewIndex === 0}
                        onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                      >
                        Prev
                      </button>
                      page {previewIndex + 1}/{pages.length}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Last layout page"
                        disabled={previewIndex === pages.length - 1}
                        onClick={() => setPreviewIndex(pages.length - 1)}
                      >
                        »
                      </button>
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
                        The preview is produced by the same renderer that writes the file, so what you see is what
                        gets exported.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="card p-4 wrap-anywhere">
              <span className="label">What will be written</span>
              <ul className="space-y-1.5 text-[12px] leading-snug text-[var(--text-2)]">
                {(multi
                  ? [
                      "ZIP · separate TXT and JSON transcripts",
                      count.toLocaleString() + " records across " + parts.length + " chats",
                      "Original media excluded.",
                    ]
                  : summary
                ).map((line) => (
                  <li key={line}>{line}</li>
                ))}
                <li>
                  {multi
                    ? "Files are grouped by chat in numbered folders."
                    : FORMAT_INFO.find((f) => f.id === format)?.note}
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
                  Image PDF uses page images. For selectable text choose Print / Save as PDF, TXT or HTML.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <Sheet
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Redaction preview"
        description="Shown only on this screen. The Before column is never written to any export."
        size="lg"
      >
        <RecordReview parts={parts} changes />
      </Sheet>

      <Sheet
        open={attachmentsOpen}
        onClose={() => setAttachmentsOpen(false)}
        title="Attachments to remove"
        description="Removed attachments lose their name, path and bytes in the output."
      >
        <div className="space-y-3">
          <label className="label" htmlFor="att-filter">
            Filter by file name
          </label>
          <input
            id="att-filter"
            type="search"
            className="input"
            value={attachmentFilter}
            onChange={(e) => {
              setAttachmentFilter(e.target.value);
              setVisibleAttachments(100);
            }}
          />
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
            {attachmentChoices.slice(0, visibleAttachments).map((a) => {
              const on = redactAttachments.includes(a.id);
              return (
                <li key={a.id}>
                  <label className="flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[12px] hover:bg-[var(--surface-2)]">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setRedaction({
                          redactAttachments: on
                            ? redactAttachments.filter((x) => x !== a.id)
                            : [...redactAttachments, a.id],
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{a.name}</span>
                    <span className="tag tag-muted">{a.category}</span>
                    <span className="tabular-nums text-[var(--text-3)]">#{a.sequence}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {attachmentChoices.length > visibleAttachments && (
            <button className="btn btn-outline" onClick={() => setVisibleAttachments((n) => n + 100)}>
              Show more attachments ({attachmentChoices.length - visibleAttachments} remaining)
            </button>
          )}
        </div>
      </Sheet>
    </div>
  );
}
