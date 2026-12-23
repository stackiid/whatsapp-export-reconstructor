import { Choice } from "@/components/Choice";
import { createPortal } from "react-dom";
import type { PrintData } from "@/core/export/print";
import { useMemo, useState, useRef } from "react";
import { formatBytes } from "@/core/archive";
import type { ArchiveEntry, ChatDocument } from "@/core/types";
import type { PreparedExport } from "@/core/export/prepare";
import type { ExportFormat } from "@/core/export/options";
import { reviewMedia } from "@/core/export/review";

const size = 25;
const number = (n: number) => n.toLocaleString();
export interface ExportPart extends PreparedExport {
  source: ChatDocument;
}

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (i: number) => void }) {
  const last = Math.max(0, Math.ceil(total / size) - 1);
  if (!last) return null;
  return (
    <nav className="flex flex-wrap items-center justify-between gap-1 py-2 text-sm" aria-label="Preview pages">
      <button className="icon-btn" aria-label="First preview page" disabled={!page} onClick={() => onPage(0)}>
        «
      </button>
      <button className="btn btn-sm btn-ghost" disabled={!page} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span className="tabular-nums">
        {page + 1} / {last + 1}
      </span>
      <button className="btn btn-sm btn-ghost" disabled={page === last} onClick={() => onPage(page + 1)}>
        Next
      </button>
      <button
        className="icon-btn"
        aria-label="Last preview page"
        disabled={page === last}
        onClick={() => onPage(last)}
      >
        »
      </button>
    </nav>
  );
}

export function RecordReview({ parts, changes = false }: { parts: ExportPart[]; changes?: boolean }) {
  const [index, pick] = useState(0);
  const [requested, show] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const part = parts[Math.min(index, parts.length - 1)];
  const { source, doc, messages } = part;
  const records = useMemo(
    () =>
      !changes
        ? messages
        : messages.filter((m) => {
            const old = source.messages[m.sequence];
            return (
              old.senderName !== m.senderName ||
              old.body !== m.body ||
              old.systemActor !== m.systemActor ||
              m.attachments.some(
                (a, i) =>
                  a.filename !== old.attachments[i].filename ||
                  a.linkedFilename !== old.attachments[i].linkedFilename ||
                  a.redacted,
              )
            );
          }),
    [changes, source, messages],
  );
  const page = Math.min(requested, Math.max(0, Math.ceil(records.length / size) - 1)),
    start = page * size;
  function move(i: number) {
    show(i);
    list.current?.scrollTo(0, 0);
  }
  return (
    <div className="min-w-0">
      {parts.length > 1 && (
        <Choice
          label="Preview chat"
          className="mb-2"
          value={String(index)}
          onChange={(value) => {
            pick(Number(value));
            move(0);
          }}
          options={parts.map((p, i) => ({
            value: String(i),
            label: `${i + 1}. ${p.source.title} · ${number(p.messages.length)}`,
          }))}
        />
      )}
      {changes && (
        <div className="mb-3 space-y-1 text-sm wrap-anywhere">
          <div>
            <strong>Source</strong> · {source.importSummary.sourceFilePath} → {doc.importSummary.sourceFilePath}
          </div>
          <div>
            <strong>Title</strong> · {source.title} → {doc.title}
          </div>
          <div>
            {number(records.length)} of {number(messages.length)} selected records change. Originals appear only in
            this review.
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm" role="status">
          {records.length
            ? number(start + 1) +
              "–" +
              number(Math.min(start + size, records.length)) +
              " of " +
              number(records.length)
            : "No records"}{" "}
          {changes ? "changed" : "selected"}
        </strong>
        {records.length > size && (
          <label className="hint">
            Page{" "}
            <input
              aria-label="Preview page"
              className="w-16 rounded-lg border border-[var(--line)] px-2 py-1"
              type="number"
              min={1}
              max={Math.ceil(records.length / size)}
              value={page + 1}
              onChange={(e) => move(Math.max(0, Number(e.target.value) - 1))}
            />
          </label>
        )}
      </div>
      <Pager page={page} total={records.length} onPage={move} />
      <div
        ref={list}
        className="thin-scroll max-h-[45vh] divide-y divide-[var(--line)] overflow-y-auto"
        tabIndex={0}
        aria-label={changes ? "Records that change, before and after redaction" : "Selected transcript"}
      >
        {records.slice(start, start + size).map((m) => (
          <article key={m.id} data-preview-record={m.sequence + 1} className="py-3 text-sm wrap-anywhere">
            <div className="hint mb-1">
              #{m.sequence + 1} · {m.rawTimestamp || "Undated"}
            </div>
            <div className={changes ? "grid gap-2 sm:grid-cols-2" : ""}>
              {(changes ? [source.messages[m.sequence], m] : [m]).map((row, i) => (
                <div key={i} className={changes ? "min-w-0 rounded-xl bg-[var(--surface-2)] p-2" : ""}>
                  {changes && <div className="label">{i ? "After" : "Before"}</div>}
                  <strong className="text-[var(--brand-ink)]" dir="auto">
                    {row.senderName ?? row.systemActor ?? "System"}
                  </strong>
                  <p className="whitespace-pre-wrap" dir="auto">
                    {row.body}
                  </p>
                  {row.attachments.map((a) => (
                    <div className="hint" key={a.id}>
                      {a.filename || a.category} {a.linkedFilename} · {a.redacted ? "removed" : a.status}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function ExportReview({
  parts,
  entries,
  format,
}: {
  parts: ExportPart[];
  entries: Map<string, ArchiveEntry>;
  format: ExportFormat;
}) {
  const media = useMemo(
    () => parts.map((part) => reviewMedia(part.messages, part.options, entries, parts.length > 1 ? "batch" : format)),
    [parts, entries, format],
  );
  const [showAll, setAll] = useState(false);
  const [view, open] = useState(false);
  const omitted = media.reduce((sum, m) => sum + m.omitted.length, 0);
  const bytes = media.reduce((sum, m) => sum + m.bytes, 0);
  const count = parts.reduce((sum, p) => sum + p.messages.length, 0);
  return (
    <section className="card min-w-0 p-4" data-export-review="">
      <h2 className="text-base font-semibold">Review before saving</h2>
      <p className="mt-1 text-sm" aria-live="polite">
        {number(count)} records · {parts.length} {parts.length === 1 ? "chat" : "separate chats"} ·{" "}
        {number(media.reduce((n, m) => n + m.files, 0))}{" "}
        {media.reduce((n, m) => n + m.files, 0) === 1 ? "file" : "files"} used ({formatBytes(bytes)})
      </p>
      <ul className="my-3 space-y-2 text-sm">
        {parts.map((part, i) => (
          <li
            key={part.source.id}
            className="flex flex-wrap items-baseline justify-between gap-1 rounded-xl bg-[var(--surface-2)] p-3"
          >
            <strong className="wrap-anywhere">
              {parts.length > 1 ? i + 1 + ". " : ""}
              {part.source.title}
            </strong>
            <span>
              {number(part.messages.length)} of {number(part.source.messages.length)} ·{" "}
              {part.redaction ? "Redaction on" : "Original text"}
            </span>
            <div className="hint w-full">
              {part.source.historyScope === "partial" ? "Partial history · " : ""}
              {number(media[i].references)} attachment references · {number(media[i].omitted.length)} without files
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">
        {parts.length > 1
          ? "Each chat gets a separate folder with TXT and JSON. No original files are included."
          : !parts[0].options.includeMedia
            ? "No original media. Attachment names may still appear in the text."
            : format === "html"
              ? "Files up to 12 MiB each can be embedded."
              : format === "zip" || format === "documentation"
                ? "Allowed originals are copied unchanged."
                : parts[0].options.snapshotMedia
                  ? "Video and audio originals are omitted. Decodable frames and waveforms can still appear. Check the layout preview."
                  : "Only supported photos and stickers can be drawn on a page."}
      </p>
      {omitted > 0 && (
        <>
          <button
            type="button"
            className="btn btn-sm btn-ghost mt-1"
            aria-expanded={showAll}
            onClick={() => setAll(!showAll)}
          >
            {showAll ? "Hide omissions" : "Review omissions"} ({number(omitted)})
          </button>
          {showAll && (
            <ol className="max-h-60 divide-y divide-[var(--line)] overflow-auto" tabIndex={0}>
              {media.map((m, i) =>
                m.omitted.map((a, j) => (
                  <li key={i + "-" + j} className="py-2 text-sm wrap-anywhere">
                    {parts.length > 1 ? "Chat " + (i + 1) + " · " : ""}#{a.record} · {a.file} · {a.reason}
                  </li>
                )),
              )}
            </ol>
          )}
        </>
      )}
      <div className="mt-3">
        <button className="btn btn-outline w-full" aria-expanded={view} onClick={() => open(!view)}>
          {view ? "Close record preview" : "Preview selected records"}
        </button>
      </div>
      {view && (
        <div className="mt-3">
          <RecordReview parts={parts} />
        </div>
      )}
    </section>
  );
}

export function PrintReview({ data }: { data: PrintData }) {
  const [launching, setLaunching] = useState(false);
  const launch = async () => {
    setLaunching(true);
    try {
      await document.fonts.load('16px "Noto Naskh Arabic"', "اردو");
      await document.fonts.ready;
      window.print();
    } finally {
      setLaunching(false);
    }
  };
  const heading = (
    <header>
      <h1 dir="auto">{data.title}</h1>
      <small>
        {data.rows.length.toLocaleString()} records · From the imported conversation · Attachment references only
      </small>
      {data.header && <p dir="auto">{data.header}</p>}
      <small>Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.</small>
    </header>
  );
  const transcript = (
    <div className="print-copy">
      {heading}
      {data.rows.map((row) => (
        <article
          key={row.sequence}
          className={[
            row.event ? "event" : row.mine ? "sent" : "received",
            row.text.length > 1000 || row.text.split("\n").length > 16 ? "long" : "",
          ].join(" ")}
        >
          <div>
            <b>
              <bdi>{row.by}</bdi>
            </b>{" "}
            · {row.time} · #{row.sequence}
          </div>
          <p dir="auto">{row.text}</p>
          {row.files.map((name, i) => (
            <small key={i}>{name}</small>
          ))}
        </article>
      ))}
    </div>
  );
  return (
    <section className="mt-3 space-y-2">
      <p className="hint">
        Choose Save as PDF in the print dialog. Turn off browser headers and footers. Fonts, emoji and text extraction
        depend on the browser. For exact text choose TXT or HTML.
      </p>
      <div
        className="max-h-80 overflow-auto rounded-xl border border-[var(--line)] bg-white p-3"
        tabIndex={0}
        aria-label="Printable transcript"
      >
        {transcript}
      </div>
      <button className="btn btn-primary" disabled={launching} onClick={() => void launch()}>
        Open print dialog
      </button>
      {createPortal(<div className="print-only">{transcript}</div>, document.body)}
    </section>
  );
}
