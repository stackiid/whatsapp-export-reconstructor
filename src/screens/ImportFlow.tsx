import { Choice } from "@/components/Choice";
import {ChatFilters} from "@/components/ChatFilters";
import { TranscriptReview } from "@/components/TranscriptReview";
import { hasChanges, reviewKey } from "@/core/review";
import type { PerSourceOverride } from "@/core/pipeline";
import { SourceControls } from "@/components/SourceControls";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/utils/cn";
import { formatPlatform, useApp, type ArchiveRecord } from "@/store";
import { buildLibraryRows, filterRows, sortRows, type LibraryArchiveInfo, type LibraryHealth, type LibraryRow, type LibrarySort } from "@/core/workspace";
import { formatBytes } from "@/core/archive";
import { STAGE_ORDER } from "@/core/pipeline";
import { healthReportFileName, healthReportToJson, healthReportToText } from "@/core/health";
import { downloadBlob } from "@/core/export/raster";
import type { ChatDocument, DateOrder, Platform } from "@/core/types";
import {
  IconAlert,
  IconAudio,
  IconGear,
  IconArchive,
  IconArrowRight,
  IconChart,
  IconCheck,
  IconClose,
  IconDoc,
  IconImage,
  IconInfo,
  IconLayers,
  IconRefresh,
  IconSearch,
  IconShield,
  IconSticker,
  IconUpload,
  IconVideo,
} from "@/components/icons";
import { Callout, Divider, KeyValue, Progress, Segmented, Spinner, Stat } from "@/components/ui";

/* ------------------------------------------------------------------ header */

function FlowHeader({ title, subtitle, onBack, action }: { action?: ReactNode; title: string; subtitle?: string; onBack?: () => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-[6px] safe-top">
      <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 py-3">
        {onBack ? (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Go back">
            <IconClose />
          </button>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-[16px] leading-tight" style={{ fontFamily: "var(--font-display)" }}>
            {title}
          </h1>
          {subtitle ? <p className="truncate text-[12px] text-[var(--text-3)]">{subtitle}</p> : null}
        </div>
        {action}
      </div>
    </header>
  );
}

/* --------------------------------------------------------------- importing */

export function ImportingView() {
  const stages = useApp((s) => s.stages);
  const fileName = useApp((s) => s.fileName);
  const importing = useApp((s) => s.importing);
  const stopping = useApp((s) => s.cancelRequested);
  const cancelImport = useApp((s) => s.cancelImport);
  const failure = useApp((s) => s.failure);
  const setScreen = useApp((s) => s.setScreen);
  const clearSession = useApp((s) => s.clearSession);
  const attempts = useApp((s) => s.archives);
  const remove = useApp((s) => s.removeArchive);
  const retry = useApp((s) => s.retryImport);
  const failed = attempts.find((a) => a.failure === failure && a.retry);
  const batch = useApp((s) => s.batch);

  const active = stages.find((s) => s.status === "active");
  const liveText = failure ? `${failure.title}. ${failure.message}` : active ? `${active.label}. ${active.detail ?? ""}` : "Working";

  return (
    <div>
      <FlowHeader
        title={failure ? "Import stopped" : batch && batch.total > 1 ? `Opening file ${batch.index + 1} of ${batch.total}` : "Opening file"}
        subtitle={fileName || undefined}
        action={importing && (
          <button type="button" className="btn btn-outline ml-auto min-h-[44px] shrink-0" onClick={cancelImport} disabled={stopping}>
            {stopping ? "Stopping…" : batch && batch.total > 1 ? "Cancel this file" : "Cancel"}
          </button>
        )}
      />
      <p className="sr-only" role="status" aria-live="polite">
        {stopping ? "Stopping import" : liveText}
      </p>

      <main className="mx-auto max-w-[720px] px-4 py-6 [overflow-wrap:anywhere]">
        {failure ? (
          <div className="space-y-3">
          <FailureCard
            title={failure.title}
            message={failure.message}
            hint={failure.hint}
            onRetry={failed ? () => void retry(failed.id) : undefined}
            onHome={() => void clearSession({ alsoClearStorage: false })}
            onSettings={() => setScreen("settings")}
          />
          {attempts.length > 1 ? <ArchivePanel archives={attempts} onRemove={remove} /> : null}
          </div>
        ) : (
          <div className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              {importing ? <Spinner size={20} /> : <IconCheck size={20} />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[16px] font-semibold">{active?.label ?? "Finishing"}</div>
                <div className="text-[12px] text-[var(--text-3)]">{active?.detail ?? "Preparing results"}</div>
              </div>

            </div>

            <ol className="mt-5 space-y-1">
              {STAGE_ORDER.map((id, index) => {
                const stage = stages.find((s) => s.id === id)!;
                return (
                  <li key={id} className="rounded-[var(--radius-sm)] px-1 py-1.5">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[12px] font-semibold tabular-nums",
                          stage.status === "done" && "border-[var(--action)] bg-[var(--action)] text-[var(--on-action)]",
                          stage.status === "active" && "border-[var(--brand)] text-[var(--brand)]",
                          stage.status === "failed" && "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]",
                          stage.status === "pending" && "border-[var(--line)] text-[var(--text-3)]",
                        )}
                      >
                        {stage.status === "done" ? <IconCheck size={16} /> : stage.status === "failed" ? <IconAlert size={16} /> : index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={cn("truncate text-[14px]", stage.status === "pending" ? "text-[var(--text-3)]" : "font-semibold")}>
                          {stage.label}
                        </div>
                        {stage.detail && stage.status !== "pending" ? (
                          <div className="text-[12px] text-[var(--text-3)]">{stage.detail}</div>
                        ) : null}
                      </div>
                      {stage.status === "active" && stage.progress !== null ? (
                        <span className="flex-none text-[12px] font-semibold tabular-nums text-[var(--brand)]">{Math.round(stage.progress * 100)}%</span>
                      ) : null}
                    </div>
                    {stage.status === "active" ? (
                      <div className="mt-2 pl-9">
                        <Progress value={stage.progress} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            <div className="mt-5 flex items-start gap-2.5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
              <span className="mt-0.5 flex-none text-[var(--brand)]">
                <IconShield size={16} />
              </span>
              <p className="text-[12px] leading-snug text-[var(--text-3)]">
                Cancel stops the current file and keeps completed chats. Any remaining files will open in order.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export function FailureCard({
  title,
  message,
  hint,
  onRetry,
  onHome,
  onSettings,
}: {
  title: string;
  message: string;
  hint?: string;
  onRetry?: () => void;
  onHome: () => void;
  onSettings?: () => void;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-[var(--line)] bg-[var(--danger-soft)] px-5 py-4">
        <span className="mt-0.5 flex-none text-[var(--danger)]">
          <IconAlert size={20} />
        </span>
        <div>
          <h2 className="text-[16px] text-[var(--danger)]" style={{ fontFamily: "var(--font-display)" }}>
            {title}
          </h2>
          <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-2)]">{message}</p>
        </div>
      </div>
      <div className="px-5 py-4">
        {hint ? (
          <Callout tone="info" title="What you can do">
            {hint}
          </Callout>
        ) : null}
        <p className="mt-4 text-[12px] leading-snug text-[var(--text-3)]">
          Your saved copy is unchanged. The selected file stays available for retry until you return to import.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {onRetry ? (
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              <IconRefresh size={16} /> Try again
            </button>
          ) : null}
          {onSettings ? (
            <button type="button" className="btn btn-outline" onClick={onSettings}>
              <IconLayers size={16} /> Adjust limits
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onHome}>
            Back to import
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ review */

export function ReviewView() {
  const conversations = useApp((s) => s.conversations);
  const inventory = useApp((s) => s.inventory);
  const timings = useApp((s) => s.timings);
  const diagnostics = useApp((s) => s.importDiagnostics);
  const unmatchedMedia = useApp((s) => s.unmatchedMedia);
  const activeArchiveId = useApp((s) => s.activeArchiveId);
  const aggregateTotals = useApp((s) => s.aggregateTotals);
  const setScreen = useApp((s) => s.setScreen);
  const setActiveConversation = useApp((s) => s.setActiveConversation);
  const setOverride = useApp((s) => s.setOverride);
  const overrides = useApp((s) => s.overrides);
  const reparse = useApp((s) => s.reparse);
  const importing = useApp((s) => s.importing);

  const mediaByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of inventory?.mediaEntries ?? []) {
      const key = entry.category ?? "other";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [inventory]);

  const unmatched = useMemo(() => unmatchedMedia.filter((entry) => entry.archiveId === activeArchiveId), [unmatchedMedia, activeArchiveId]);
  // When the reader requests review, start with that transcript and its date choices.
  const focused = useApp((s) => s.previousScreen === "conversation" ? s.activeConversationId : null);
  const active = conversations.find((doc) => doc.id === focused);
  const reviewCard = (doc: ChatDocument) => (
    <DetectionCard key={doc.id} doc={doc} overrides={overrides} setOverride={setOverride} onOpen={() => {
      setActiveConversation(doc.id);
      setScreen("conversation");
    }} />
  );
  const ambiguous = conversations.filter((c) => c.detection.dateOrderAmbiguous);

  return (
    <div>
      <FlowHeader title="Import review" onBack={conversations.length ? () => setScreen(active || conversations.length === 1 ? "conversation" : "library") : undefined} subtitle={inventory ? `${inventory.entries.length.toLocaleString()} entries inspected` : undefined} />
      <main className="mx-auto max-w-[1120px] space-y-6 px-4 py-6">
        {active && reviewCard(active)}
        {aggregateTotals.archiveCount > 1 ? (
          <Callout tone="info" title="Session aggregate, all imported archives">
            {aggregateTotals.archiveCount.toLocaleString()} archives, {aggregateTotals.conversationCount.toLocaleString()} conversations, {aggregateTotals.entryCount.toLocaleString()} entries, {aggregateTotals.mediaCount.toLocaleString()} media files, and {formatBytes(aggregateTotals.totalUncompressedBytes)} uncompressed. The inventory and timings below belong only to the selected archive.
          </Callout>
        ) : null}
        {ambiguous.length > 0 && !active ? (
          <Callout tone="warn" title="Date convention needs your confirmation">
            {ambiguous.length} conversation(s) have uncertain day and month order. Compare the dates below or read now in source order.
          </Callout>
        ) : null}

        {inventory ? (
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
                Archive inventory
              </h2>
              <span className="tag tag-muted">
                <IconArchive size={12} /> measured, not estimated
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Stat label="Archive size" value={formatBytes(inventory.fileSize)} />
              <Stat label="Entries" value={inventory.entries.length.toLocaleString()} />
              <Stat label="Nested archives" value={inventory.nestedArchives.length.toLocaleString()} tone={inventory.nestedArchives.length ? "ok" : "muted"} />
              <Stat label="Uncompressed" value={formatBytes(inventory.totalUncompressedBytes)} />
              <Stat label="Text files" value={inventory.textEntries.length.toLocaleString()} />
              <Stat label="Media files" value={inventory.mediaEntries.length.toLocaleString()} />
              <Stat label="Rejected entries" value={inventory.rejectedEntries.length.toLocaleString()} tone={inventory.rejectedEntries.length ? "danger" : "muted"} />
              <Stat label="Max depth" value={inventory.maxDepthReached} />
            </div>

            {mediaByCategory.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {mediaByCategory.map(([category, count]) => (
                  <span key={category} className="chip chip-static">
                    <CategoryIcon category={category} /> {category} · {count.toLocaleString()}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[14px] text-[var(--text-3)]">
                No media files were found. This looks like a "without media" export; attachments will be shown as referenced but missing.
              </p>
            )}

            {inventory.flags.length > 0 ? (
              <div className="mt-4">
                <span className="label">Safety flags raised</span>
                <div className="flex flex-wrap gap-2">
                  {inventory.flags.map((flag) => (
                    <span key={flag} className="tag tag-warn">
                      {flag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {inventory.violations.length > 0 ? (
              <details className="mt-4 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2">
                <summary className="cursor-pointer text-[14px] font-semibold">
                  {inventory.violations.length} limit or safety note{inventory.violations.length > 1 ? "s" : ""}
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {inventory.violations.slice(0, 40).map((v, i) => (
                    <li key={i} className="text-[12px] leading-snug text-[var(--text-2)]">
                      {v}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            {timings ? (
              <div className="mt-4">
                <span className="label">Measured timings</span>
                <KeyValue
                  items={[
                    ["Total", `${timings.totalMs.toLocaleString()} ms`],
                    ["Archive inspection", `${timings.inspectMs.toLocaleString()} ms`],
                    ["Parsing + normalization", `${timings.parseMs.toLocaleString()} ms`],
                    ["Attachment matching", `${timings.associateMs.toLocaleString()} ms`],
                  ]}
                />
              </div>
            ) : null}
          </section>
        ) : (
          <Callout tone="warn" title="No archive selected">
            Select an imported conversation to load its archive-specific inventory and processing timings.
          </Callout>
        )}

        {conversations.filter((doc) => doc !== active).map(reviewCard)}

        {unmatched.length > 0 ? (
          <section className="card p-5 sm:p-6">
            <h2 className="text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Unreferenced files in the archive
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-3)]">
              {unmatched.length.toLocaleString()} media file(s) exist in the archive but are not named by any message. They are listed in the gallery
              rather than silently attached to a message.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {unmatched.slice(0, 24).map((entry) => (
                <span key={entry.id} className="chip chip-static" title={entry.path}>
                  <CategoryIcon category={entry.category ?? "other"} /> {entry.name.length > 26 ? `${entry.name.slice(0, 24)}…` : entry.name}
                </span>
              ))}
              {unmatched.length > 24 ? <span className="chip chip-static">+{unmatched.length - 24} more</span> : null}
            </div>
          </section>
        ) : null}

        {diagnostics.length > 0 ? (
          <section className="card p-5 sm:p-6">
            <h2 className="text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Import diagnostics
            </h2>
            <ul className="mt-3 space-y-1.5">
              {diagnostics.slice(0, 60).map((d, i) => (
                <li key={i} className="flex gap-2 text-[12px] leading-snug text-[var(--text-2)]">
                  <span className="mt-[3px] flex-none text-[var(--text-3)]">
                    <IconInfo size={16} />
                  </span>
                  {d}
                </li>
              ))}
            </ul>
            {diagnostics.length > 60 ? <p className="mt-2 text-[12px] text-[var(--text-3)]">+{diagnostics.length - 60} more in Settings → Diagnostics</p> : null}
          </section>
        ) : null}

        <div className="safe-bottom flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActiveConversation(conversations[0].id);
              setScreen(conversations.length > 1 ? "library" : "conversation");
            }}
          >
            {conversations.length > 1 ? `Open library (${conversations.length})` : "Open conversation"} <IconArrowRight size={16} />
          </button>
          <button type="button" className="btn btn-outline" disabled={importing || !conversations.some(c => hasChanges(c,overrides[reviewKey(c)]))} onClick={() => void reparse()}>
            <IconRefresh size={16} /> Re-parse with corrected settings
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setScreen("settings")}>
            Settings
          </button>
        </div>
      </main>
    </div>
  );
}

function DetectionCard({
  doc,
  overrides,
  setOverride,
  onOpen,
}: {
  doc: ChatDocument;
  overrides: Record<string, PerSourceOverride>;
  setOverride: (archiveId: string, path: string, override: PerSourceOverride) => void;
  onOpen: () => void;
}) {
  const overrideKey = reviewKey(doc);
  const reparse = useApp(s => s.reparse);
  const busy = useApp(s => s.importing);
  const archive = useApp(s => s.archives.find(a => a.id === doc.sourceArchiveId));
  const dirty = hasChanges(doc,overrides[overrideKey]);
  const override = overrides[overrideKey] ?? {};
  const d = doc.detection;
  const platformValue = override.platform ?? "auto";
  const dateValue = override.dateOrder ?? "auto";

  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              {doc.title}
            </h3>
            <span className="tag tag-muted">{doc.kind === "group" ? "group" : doc.kind === "direct" ? "one-to-one" : "type unknown"}</span>
            {d.dateOrderAmbiguous ? <span className="tag tag-warn">date ambiguous</span> : null}
          </div>
          <p className="mt-1 truncate text-[12px] text-[var(--text-3)]" title={doc.importSummary.sourceFilePath}>
            {archive?.fileName} · {doc.importSummary.sourceFilePath} · {archive?.sha256?.slice(0,8) ?? doc.id.slice(-8)}
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={onOpen}>
          Open <IconArrowRight size={16} />
        </button>
      </header>

      <div className="grid min-w-0 grid-cols-1 gap-4 px-3 py-4 sm:px-5 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="grid grid-cols-2 gap-2.5">
            <Stat label="Records" value={doc.importSummary.messageCount.toLocaleString()} />
            <Stat label="Participants" value={doc.participants.length.toLocaleString()} />
            <Stat label="System events" value={doc.importSummary.systemEventCount.toLocaleString()} tone="muted" />
            <Stat label="Multiline" value={doc.importSummary.multilineCount.toLocaleString()} tone="muted" />
            <Stat label="Attachments linked" value={doc.importSummary.attachmentsLinked.toLocaleString()} tone={doc.importSummary.attachmentsLinked ? "ok" : "muted"} />
            <Stat label="Omitted by export" value={doc.importSummary.attachmentsOmitted.toLocaleString()} tone="muted" />
            <Stat label="Ambiguous" value={doc.importSummary.attachmentsAmbiguous.toLocaleString()} tone={doc.importSummary.attachmentsAmbiguous ? "warn" : "muted"} />
            <Stat label="Linked without preview" value={doc.importSummary.attachmentsUnsupported.toLocaleString()} tone="muted" />
            <Stat label="Linked by you" value={doc.importSummary.attachmentsManual.toLocaleString()} tone="muted" />
            <Stat label="Attachments missing" value={doc.importSummary.attachmentsMissing.toLocaleString()} tone={doc.importSummary.attachmentsMissing ? "warn" : "muted"} />
          </div>
          <div className="mt-3">
            <span className="label">Encoding & span</span>
            <KeyValue
              items={[
                ["Encoding", doc.importSummary.encoding],
                ["Lines read", doc.importSummary.lineCount.toLocaleString()],
                ["Unparsed lines", doc.importSummary.skippedLines.toLocaleString()],
                ["Date decision", d.dateState],
                ["Excluded dates", doc.importSummary.unresolvedDates.toLocaleString()],
                ["First resolved", doc.firstTimestampIso ? doc.firstTimestampIso.replace("T", " ") : "no parseable timestamp"],
                ["Last resolved", doc.lastTimestampIso ? doc.lastTimestampIso.replace("T", " ") : "no parseable timestamp"],
              ]}
            />
          </div>
        </div>

        <div className="order-first min-w-0 space-y-4">
          <TranscriptReview doc={doc} />
          <Segmented
            label="Export origin"
            size="sm"
            value={platformValue}
            options={[
              { value: "auto", label: "Unknown" },
              { value: "android", label: "Android" },
              { value: "ios", label: "iOS" },
              { value: "web", label: "Web" },
            ]}
            onChange={(value) => setOverride(doc.sourceArchiveId ?? "", doc.importSummary.sourceFilePath, { platform: value as Platform | "auto" })}
          />
          <Segmented
            label="Date convention"
            size="sm"
            value={dateValue}
            options={[
              { value: "auto", label: "Auto" },
              { value: "DD/MM/YYYY", label: "DD/MM" },
              { value: "MM/DD/YYYY", label: "MM/DD" },
              { value: "YYYY/MM/DD", label: "YYYY/MM" },
            ]}
            onChange={(value) => setOverride(doc.sourceArchiveId ?? "", doc.importSummary.sourceFilePath, { dateOrder: value as DateOrder | "auto" })}
          />

          <p className="hint">Applied date order · {d.dateOrder === "unknown" ? "Undetermined" : d.dateOrder} ({d.dateState})</p>
          <label className="review-scope flex cursor-pointer items-center gap-2 text-[14px]">
            <input type="checkbox" className="h-5 w-5" checked={override.partial ?? doc.historyScope === "partial"}
              onChange={e => setOverride(doc.sourceArchiveId ?? "",doc.importSummary.sourceFilePath,{ partial: e.target.checked })} />
            This export contains only part of the history
          </label>
          <p className="hint">Use this for a date range or a known gap. Leaving it unchecked means coverage is unknown.</p>
          {dirty ? <button type="button" disabled={busy} className="btn btn-primary btn-sm" onClick={() => void reparse(doc.id)}>
            Apply to this transcript
          </button> : null}

          <div>
            <span className="label">Detection evidence</span>
            <ul className="space-y-1.5">
              {[...d.platformEvidence, ...d.dateOrderEvidence].map((evidence, i) => (
                <li key={i} className="flex gap-2 text-[12px] leading-snug text-[var(--text-2)]">
                  <span className="mt-[3px] flex-none text-[var(--brand)]">
                    <IconCheck size={16} />
                  </span>
                  {evidence}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={cn("tag", d.platformConfidence === "high" ? "tag-ok" : d.platformConfidence === "medium" ? "tag-warn" : "tag-danger")}>
              platform confidence · {d.originConfirmed ? "owner confirmed" : "unknown"}
            </span>
            <span className={cn("tag", d.dateOrderConfidence === "high" ? "tag-ok" : d.dateOrderConfidence === "medium" ? "tag-warn" : "tag-danger")}>
              date decision · {d.dateState}
            </span>
            <span className="tag tag-muted">clock: {d.clock}</span>
            <span className="tag tag-muted">media: {d.mediaPresent ? "present" : "absent"}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

function CategoryIcon({ category }: { category: string }) {
  if (category === "image") return <IconImage size={16} />;
  if (category === "video") return <IconVideo size={16} />;
  if (category === "audio") return <IconAudio size={16} />;
  if (category === "sticker") return <IconSticker size={16} />;
  if (category === "document") return <IconDoc size={16} />;
  return <IconLayers size={16} />;
}


/* ----------------------------------------------------------------- library */

const SORT_LABELS: Record<LibrarySort, string> = {
  name: "Name",
  "import-date": "Import date (newest first)",
  "message-count": "Message count",
  platform: "Platform",
};

const HEALTH_LABELS: Record<LibraryHealth, string> = {
  healthy: "Healthy",
  warnings: "Warnings",
  problems: "Problems",
  failed: "Failed",
  unknown: "Unknown",
};

function ConversationCard({ row, doc, previews, details, onOpen }: {
  row: LibraryRow; doc: ChatDocument; previews: boolean; details: boolean; onOpen: () => void;
}) {
  const initials = doc.title.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("");
  const resume=useApp(s=>s.anchors[doc.id]?.messageId ?? s.marks[doc.id]?.readingPosition);
  const last = previews && doc.messages[doc.messages.length - 1];
  return (
    <button type="button" className="card chat-choice" onClick={onOpen}>
      <span className="list-avatar" aria-hidden="true">{initials || "?"}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2">
          <bdi title={row.title} className="min-w-0 truncate text-[16px] font-semibold">{row.title}</bdi>
          <span className="hint">{doc.kind}</span>
          {doc.historyScope === "partial" && <span className="tag tag-warn">Partial history</span>}
          {doc.detection.dateOrderAmbiguous && <span className="tag tag-warn">Check dates</span>}
        </span>
        {last && <bdi className="my-1 block truncate text-[14px]" data-testid="chat-preview">
          {last.body.slice(0, 140) || "Attachment"}
        </bdi>}
        <span className="hint block">
          {row.messageCount.toLocaleString()} records · {doc.participants.length} participants
          {row.mediaCount > 0 && <> · {row.mediaCount} media matched</>}
          {doc.importSummary.attachmentsMissing > 0 && <> · {doc.importSummary.attachmentsMissing} missing</>}
        </span>
        <span title={row.archiveName} className="hint block truncate"><bdi>{row.archiveName}</bdi>{row.marked?" · Marked":""}{resume?" · Resume":""}</span>
        {details && <span className="hint mt-1 block">
          {row.archiveName} · {row.firstDate ?? "-"} → {row.lastDate ?? "-"}
          {doc.importSummary.attachmentsOmitted > 0 && <> · {doc.importSummary.attachmentsOmitted} omitted</>}
          {row.importedAt && <> · Imported {new Date(row.importedAt).toLocaleString()}</>}
        </span>}
        <span className={details ? "hint block" : "sr-only"}>
          {formatPlatform(row.platform)}. Archive health: {HEALTH_LABELS[row.health]}.
          {row.lastOpenedAt ? ` last opened ${new Date(row.lastOpenedAt).toLocaleString()}` : " not opened yet"}
        </span>
      </span>
      <IconArrowRight size={20} />
    </button>
  );
}

export function LibraryView() {
  const conversations = useApp((s) => s.conversations);
  const setActiveConversation = useApp((s) => s.setActiveConversation);
  const setScreen = useApp((s) => s.setScreen);
  const inventory = useApp((s) => s.inventory);
  const archives = useApp((s) => s.archives);
  const removeArchive = useApp((s) => s.removeArchive);
  const marks = useApp((s) => s.marks);
  const sort = useApp((s) => s.librarySort);
  const filter = useApp((s) => s.libraryFilter);
  const setSort = useApp((s) => s.setLibrarySort);
  const setFilter = useApp((s) => s.setLibraryFilter);
  const storageMode = useApp((s) => s.storageMode);
  const importedCount = archives.filter((a) => a.status === "imported").length;
  const [grouped, setGrouped] = useState(false);
  const previews = useApp(s=>s.showPreviews);
  const [details, setDetails] = useState(false);

  const archiveInfo = useMemo<LibraryArchiveInfo[]>(
    () =>
      archives
        .filter((a) => a.status === "imported")
        .map((a) => ({ id: a.id, fileName: a.fileName, importedAt: a.importedAt, health: a.report?.status ?? "unknown", conversationIds: a.conversationIds })),
    [archives],
  );
  const rows = useMemo(() => sortRows(filterRows(buildLibraryRows(conversations, archiveInfo, marks), filter), sort), [conversations, archiveInfo, marks, filter, sort]);
  const docById = useMemo(() => new Map(conversations.map((c) => [c.id, c])), [conversations]);
  const platforms = useMemo(() => [...new Set(conversations.map((c) => c.sourcePlatform))].sort(), [conversations]);
  const filtersActive = (filter.category??"All")!=="All" || filter.platform !== "all" || filter.health !== "all" || filter.text.trim() !== "";

  const open = (id: string) => {
    useApp.setState({listScroll: null});
    setActiveConversation(id);
    setScreen("conversation");
  };

  const groups = useMemo(() => {
    if (!grouped || archiveInfo.length < 2) return [{ key: "all", title: "", rows }];
    return archiveInfo
      .map((a) => ({ key: a.id, title: a.fileName, rows: rows.filter((r) => r.archiveId === a.id) }))
      .filter((g) => g.rows.length > 0);
  }, [grouped, archiveInfo, rows]);

  return (
    <div>
      <FlowHeader
        title="Reconstructed conversations"
        action={<button type="button" className="icon-btn ml-auto" aria-label="Settings" title="Settings" onClick={() => setScreen("settings")}><IconGear size={20} /></button>}
        subtitle={`${conversations.length} conversation${conversations.length === 1 ? "" : "s"} from ${importedCount} archive${importedCount === 1 ? "" : "s"}`}
      />
      <main className="chat-library mx-auto max-w-[880px] space-y-3 px-3 py-3 sm:px-5">
        <section className="card space-y-2 p-4" aria-label="Library controls">
            <div>
              <label htmlFor="lib-text" className="hint mb-1 block">
                Filter by title, participant or archive
              </label>
              <input id="lib-text" type="search" autoComplete="off" spellCheck={false} className="input" value={filter.text} onChange={(e) => setFilter({ text: e.target.value })} placeholder="Find a conversation" />
            </div>
          <ChatFilters/>
          <div className="list-options">
            <button type="button" className="chip" aria-pressed={previews} onClick={() => useApp.setState({showPreviews:!previews})}>
              {previews ? "Hide previews" : "Show previews"}
            </button>
            <button type="button" className="chip" onClick={() => setScreen("review")}>
              <IconInfo size={16} /> Detection &amp; inventory
            </button>
          </div>
          <details>
            <summary className="cursor-pointer py-2 text-[14px] font-semibold text-[var(--brand)]">Sort and filter</summary>
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="lib-sort" className="hint mb-1 block">
                Sort by
              </label>
              <Choice
                id="lib-sort"
                label="Sort by"
                value={sort}
                onChange={setSort}
                options={(Object.keys(SORT_LABELS) as LibrarySort[]).map((key) => ({
                  value: key, label: SORT_LABELS[key],
                }))}
              />
            </div>
            <div>
              <label htmlFor="lib-health" className="hint mb-1 block">
                Archive status
              </label>
              <Choice<LibraryHealth | "all">
                id="lib-health"
                label="Archive status"
                value={filter.health}
                onChange={(health) => setFilter({ health })}
                options={[
                  { value: "all", label: "All" },
                  ...(["healthy", "warnings", "problems"] as const).map((key) => ({
                    value: key, label: HEALTH_LABELS[key],
                  })),
                ]}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Platform filter">
            <span className="text-[12px] font-semibold text-[var(--text-3)]">Platform</span>
            <button type="button" className="chip" aria-pressed={filter.platform === "all"} onClick={() => setFilter({ platform: "all" })}>
              All
            </button>
            {platforms.map((p) => (
              <button key={p} type="button" className="chip" aria-pressed={filter.platform === p} onClick={() => setFilter({ platform: p })}>
                {formatPlatform(p)}
              </button>
            ))}
            <button type="button" className="chip" aria-pressed={details} onClick={() => setDetails((v) => !v)}>
              {details ? "Hide file details" : "Show file details"}
            </button>
            {archiveInfo.length > 1 ? (
              <button type="button" className="chip ml-auto" aria-pressed={grouped} onClick={() => setGrouped((g) => !g)}>
                Group by archive
              </button>
            ) : null}
          </div>
          </details>
          {archives.some((a) => a.failure) && <button type="button" className="block min-h-[44px] text-left text-[14px] font-semibold text-[var(--brand)] underline"
            onClick={() => {
              const target = document.getElementById("archives-heading");
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: "center" });
            }}>Some files did not open. Review and retry</button>}
          <p className="text-[14px] text-[var(--text-3)]" aria-live="polite">
            Showing {rows.length} of {conversations.length} conversation{conversations.length === 1 ? "" : "s"}
            {filtersActive ? " (filters active)" : ""}.
          </p>
        </section>

        {groups.map((group) => (
          <section key={group.key} aria-label={group.title || "Conversations"} className="space-y-3">
            {group.title ? <h2 className="pt-2 text-[14px] font-semibold text-[var(--text-2)]">{group.title}</h2> : null}
            {group.rows.map((row) => {
              const doc = docById.get(row.conversationId);
              return doc ? <ConversationCard key={row.conversationId} row={row} doc={doc} previews={previews} details={details} onOpen={() => open(row.conversationId)} /> : null;
            })}
          </section>
        ))}
        {rows.length === 0 ? (
          <Callout tone="warn" title="No conversation matches these filters">
            <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setFilter({ platform: "all", health: "all", text: "",category:"All" })}>
              Clear filters
            </button>
          </Callout>
        ) : null}

        <Divider />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              if (!useApp.getState().activeConversationId && conversations[0]) setActiveConversation(conversations[0].id);
              if (conversations.length > 1) useApp.getState().setSearchScope("all");
              setScreen("search");
            }}
          >
            <IconSearch size={16} /> Search{conversations.length > 1 ? " all conversations" : ""}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              if (!useApp.getState().activeConversationId && conversations[0]) setActiveConversation(conversations[0].id);
              setScreen("analytics");
            }}
          >
            <IconChart size={16} /> Analytics
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setScreen("landing")}>
            <IconUpload size={16} /> Open another ZIP or TXT
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setScreen("settings")}>
            Manage local data
          </button>
        </div>
        <p className="hint">{storageMode === "indexeddb" ? "Only a file you explicitly save can reopen after reload." : "Chats stay in memory until you close or reload this tab."}</p>
        <ArchivePanel archives={archives} onRemove={removeArchive} />
        {inventory ? (
          <p className="text-[12px] text-[var(--text-3)]">
            Source: {inventory.fileName} · {formatBytes(inventory.fileSize)} · {inventory.entries.length.toLocaleString()} entries
          </p>
        ) : null}
      </main>
    </div>
  );
}

/* ------------------------------------------------------- archive summaries */

const STATUS_LABEL: Record<ArchiveRecord["status"], string> = {
  imported: "Imported",
  duplicate: "Skipped: duplicate",
  failed: "Failed",
  cancelled: "Cancelled",
};

function saveReport(record: ArchiveRecord, format: "json" | "txt") {
  if (!record.report) return;
  const text = format === "json" ? healthReportToJson(record.report) : healthReportToText(record.report);
  const type = format === "json" ? "application/json" : "text/plain";
  downloadBlob(new Blob([text], { type: `${type};charset=utf-8` }), healthReportFileName(record.fileName, format));
}

export function ArchivePanel({ archives, onRemove }: { archives: ArchiveRecord[]; onRemove: (id: string) => void }) {
  const retry = useApp((s) => s.retryImport);
  if (archives.length === 0) return null;
  return (
    <section className="card p-4" aria-labelledby="archives-heading">
      <h2 id="archives-heading" tabIndex={-1} className="text-[14px] font-semibold">
        Archives in this session
      </h2>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {archives.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <div className="min-w-0 flex-1 basis-[180px]">
              <div className="text-[14px] font-semibold [overflow-wrap:anywhere]">{a.fileName}</div>
              <div className="text-[12px] text-[var(--text-3)]">
                {formatBytes(a.fileSize)}
                {a.sha256 ? ` · SHA-256 ${a.sha256.slice(0, 16)}…` : ""}
                {a.status === "imported" ? ` · ${a.conversationIds.length} conversation${a.conversationIds.length === 1 ? "" : "s"}` : ""}
                {a.duplicateOf ? ` · identical to ${a.duplicateOf}` : ""}
                {a.failure ? ` · ${a.failure.title}` : ""}
              </div>
            </div>
            <span
              className={cn(
                "tag",
                a.status === "imported" && (a.report?.status === "healthy" ? "tag-ok" : "tag-warn"),
                a.status !== "imported" && "tag-muted",
              )}
            >
              {a.status === "imported" && a.report ? `${STATUS_LABEL[a.status]} · ${a.report.status}` : STATUS_LABEL[a.status]}
            </span>
            {a.report ? (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => saveReport(a, "json")} aria-label={`Download health report (JSON) for ${a.fileName}`}>
                  Health report JSON
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => saveReport(a, "txt")} aria-label={`Download health report (text) for ${a.fileName}`}>
                  TXT
                </button>
              </>
            ) : null}
            {a.status === "imported" ? (
              <SourceControls source={a} onRemove={onRemove} />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {a.retry ? <button type="button" className="btn btn-outline btn-sm" onClick={() => void retry(a.id)} aria-label={`Retry ${a.fileName}`}>Retry</button> : null}
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Dismiss ${a.fileName}`} onClick={() => onRemove(a.id)}>Dismiss</button>
              </div>
            )}
            {a.failure ? <p className="hint basis-full">{a.failure.message} {a.failure.hint}</p> : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-[var(--text-3)]">
        Health reports list file names, counts and diagnostics. They contain no message text.
      </p>
    </section>
  );
}
