import { AddressLink } from "@/components/LinkedText";
import { useMemo, useState, useRef, useLayoutEffect } from "react";
import { useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import { archiveUsage, linkLabel, manualLink, mediaScope } from "@/core/associate";
import { diagnosticsText, type LinkChoice } from "@/core/mediaLinks";
import { BROWSER_RENDERABLE } from "@/core/signatures";
import type { ArchiveEntry, ChatAttachment, ChatDocument } from "@/core/types";
import { CategoryGlyph, DownloadOriginal, MediaViewer, useLazyObjectUrl, type ViewerItem } from "@/components/messages";
import { IconChevronLeft, IconArrowLeft } from "@/components/icons";

const pageSize = 24;
const labels = {
  matched: "Linked",
  omitted: "Omitted by export",
  ambiguous: "Choose a file",
  missing: "Named but missing",
  unsupported: "No preview",
};
const tabs = ["Linked", "Links", "Documents", "Review attachments", "Your links", "Unused files"] as const;
type Tab = (typeof tabs)[number];

function Thumbnail({ entry, wide = false }: { entry?: ArchiveEntry; wide?: boolean }) {
  const enabled = !!entry && !entry.flags.includes("active-content") && BROWSER_RENDERABLE[entry.mime ?? ""] === "image";
  const { ref, url } = useLazyObjectUrl(entry, enabled);
  return (
    <div
      ref={ref}
      className={`grid w-full place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-2)] ${wide ? "aspect-[5/4] sm:aspect-[3/2]" : "aspect-square"}`}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : (
        <CategoryGlyph category={entry?.category ?? "other"} size={26} />
      )}
    </div>
  );
}

function ReviewCard({
  docId,
  attachment: a,
  entry,
  files,
  go,
  focus,
  record,
  caption,
}: {
  focus: boolean;
  record: number;
  caption: string;
  docId: string;
  attachment: ChatAttachment;
  entry?: ArchiveEntry;
  files: ArchiveEntry[];
  go: () => void;
}) {
  const link = useApp((s) => s.linkAttachment);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(focus && files.length > 0);
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const matches = useMemo(() => {
    if (!expanded) return [];
    const candidates = !all && a.candidateEntryIds?.length ? new Set(a.candidateEntryIds) : null;
    return files.filter(
      (file) => (!candidates || candidates.has(file.id)) && file.path.toLowerCase().includes(query.trim().toLowerCase()),
    );
  }, [all, a.candidateEntryIds, expanded, files, query]);
  async function choose(choice: LinkChoice) {
    if (busy) return;
    setBusy(true);
    try {
      if (await link(docId, a.id, choice)) {
        setExpanded(false);
        setAll(false);
        setQuery("");
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="card min-w-0 p-3 sm:p-5">
      <p className="mb-2 truncate text-[12px] text-[var(--text-3)]">
        Record {record}
        {caption ? ` · ${caption}` : ""}
      </p>
      <div className="flex items-start gap-3">
        {entry ? (
          <div className="w-16 shrink-0">
            <Thumbnail entry={entry} />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-[var(--brand)]">{linkLabel(a) || labels[a.status]}</p>
          <h3 className="break-all font-semibold" dir="auto">
            {a.filename || (a.category === "other" ? "Media" : a.category)}
          </h3>
          {entry ? (
            <p dir="auto" className="hint break-all">
              {entry.path}
            </p>
          ) : null}
          <p className="hint">{a.statusReason}</p>
        </div>
      </div>
      {expanded ? (
        <div className="mt-3 space-y-2">
          {(!a.candidateEntryIds?.length || all || a.candidateEntryIds.length > 6) && files.length > 6 ? (
            <input
              className="input"
              aria-label="Filter files by path"
              placeholder="Filter files by path"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(8);
              }}
            />
          ) : null}
          {!matches.length ? <p className="hint">No file matches this path.</p> : null}
          <div
            className={matches.length <= 2 ? "grid grid-cols-2 gap-3" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"}
          >
            {matches.slice(0, limit).map((f) => (
              <div key={f.id} className="flex min-w-0 flex-col">
                <Thumbnail entry={f} wide />
                <p dir="auto" className="mt-2 flex-1 wrap-anywhere text-[12px] font-semibold sm:text-[14px]">
                  {f.path}
                </p>
                <p className="hint">
                  {formatBytes(f.uncompressedSize ?? 0)} · {f.category}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary min-h-10 flex-1"
                    aria-label={`Link ${f.path}`}
                    disabled={busy}
                    onClick={() => void choose({ entryId: f.id })}
                  >
                    <span className="sm:hidden">Link</span>
                    <span className="hidden sm:inline">Link this file</span>
                  </button>
                  <DownloadOriginal compact entry={f} />
                </div>
              </div>
            ))}
          </div>
          {matches.length > limit ? (
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setLimit(limit + 8)}>
              Show more files
            </button>
          ) : null}
          {a.candidateEntryIds?.length && files.length > a.candidateEntryIds.length ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setAll(!all);
                setQuery("");
                setLimit(8);
              }}
            >
              {all ? "Show only candidates" : "Browse this export"}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {files.length ? (
          <button
            type="button"
            aria-expanded={expanded}
            className="btn btn-sm btn-outline"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? "Hide files"
              : a.candidateEntryIds?.length
                ? `Compare ${a.candidateEntryIds.length} files`
                : "Browse this export"}
          </button>
        ) : null}
        <label className="btn btn-sm btn-outline relative cursor-pointer focus-within:ring-2">
          Choose from device
          <input
            type="file"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void choose({ file });
            }}
          />
        </label>
        {manualLink(a) ? (
          <button type="button" disabled={busy} className="btn btn-sm btn-outline" onClick={() => void choose({ undo: true })}>
            Undo link
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={go}>
          View message
        </button>
        {entry ? <DownloadOriginal entry={entry} /> : null}
      </div>
    </article>
  );
}

function saveCounts(summary: string) {
  const url = URL.createObjectURL(new Blob([summary, "\n"], { type: "text/plain;charset=utf-8" }));
  const el = document.createElement("a");
  el.href = url;
  el.download = "attachment-counts.txt";
  document.body.appendChild(el);
  el.click();
  el.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function GalleryScreen() {
  const doc = useApp((s) => s.conversations.find((d) => d.id === s.activeConversationId));
  const setScreen = useApp((s) => s.setScreen);
  const focus = useApp((s) => s.reviewAttachmentId);
  return doc ? (
    <Gallery key={doc.id + ":" + (focus ?? "")} doc={doc} />
  ) : (
    <div className="mx-auto max-w-lg p-6 text-center">
      <h1 className="text-[20px] font-semibold">No media to show</h1>
      <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
        Import a chat
      </button>
    </div>
  );
}

function Gallery({ doc }: { doc: ChatDocument }) {
  const setScreen = useApp((s) => s.setScreen);
  const conversations = useApp((s) => s.conversations);
  const entries = useApp((s) => s.entriesById);
  const inventory = useApp((s) => s.inventoriesByArchive[doc.sourceArchiveId ?? ""]);
  const index = useApp((s) => s.indexes[doc.id]);
  const links = index.links;
  const focus = useApp((s) => s.reviewAttachmentId);
  const [saved] = useState(()=>focus?undefined:useApp.getState().galleryViews[doc.id]);
  const [tab, setTab] = useState<Tab>(focus ? "Review attachments" : tabs.find(t=>t===saved?.tab)??"Linked");
  const [counts, setCounts] = useState(saved?.counts??false);
  const [category, setCategory] = useState(saved?.category??"All");
  const [limit, setLimit] = useState(saved?.limit??pageSize);
  const container=useRef<HTMLDivElement>(null);
  const position=useRef(saved?.scroll??0);
  const view=useRef({tab,counts,category,limit});
  useLayoutEffect(()=>{
    if(view.current.tab!==tab || view.current.category!==category || view.current.counts!==counts)position.current=0;
    view.current={tab,counts,category,limit};
    if(container.current)container.current.scrollTop=position.current;
  },[tab,counts,category,limit]);
  // A sliding panel remains mounted while it exits. Save on departure so an
  // immediate reopen can restore its tab before the exit animation finishes.
  const inGallery = useApp((s) => s.screen === "gallery");
  useLayoutEffect(() => {
    if (!inGallery) return;
    return () => {
      useApp.setState((s) => s.indexes[doc.id] ? {
        galleryViews: { ...s.galleryViews, [doc.id]: { ...view.current, scroll: position.current } },
      } : {});
    };
  }, [doc.id, inGallery]);
  const [viewer, setViewer] = useState<string | null>(null);
  const go = (messageId: string) => {
    setViewer(null);
    useApp.getState().setFocusMessage(messageId);
    setScreen("conversation");
  };
  const scope = useMemo(() => inventory && mediaScope(doc, inventory), [doc, inventory]);
  const usage = useMemo(() => inventory && archiveUsage(inventory, conversations), [inventory, conversations]);
  const items = useMemo(
    () =>
      index.attachments
        .map((seq) => doc.messages[seq])
        .flatMap((m) =>
          m.attachments.map(
            (attachment) =>
              ({
                record: m.sequence + 1,
                caption: m.body.slice(0, 110),
                attachment,
                entry: attachment.entryId ? entries.get(attachment.entryId) : undefined,
                messageId: m.id,
              }) satisfies ViewerItem & { record: number; caption: string },
          ),
        ),
    [doc, entries, index],
  );
  const documents = items.filter((i) => i.attachment.category === "document");
  const linked = items.filter((i) => i.entry);
  const choices = items.filter((i) => manualLink(i.attachment));
  const review = [
    ...items.filter((i) => !i.entry),
    ...linked.filter((i) => i.attachment.status === "unsupported"),
    ...linked.filter((i) => i.attachment.status !== "unsupported"),
  ];
  if (focus) {
    const pos = review.findIndex((item) => item.attachment.id === focus);
    if (pos > 0) review.unshift(...review.splice(pos, 1));
  }
  const list =
    tab === "Documents"
      ? documents
      : tab === "Links"
        ? []
        : tab === "Linked"
          ? linked
          : tab === "Your links"
            ? choices
            : review;
  const keyFor = (item: ViewerItem) => (tab === "Review attachments" ? item.attachment.status : item.attachment.category);
  const totals = new Map<string, number>();
  for (const item of list) {
    const key = keyFor(item);
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  const categories = [...totals.keys()];
  // A link may remove the last item matching the selected filter.
  const selected = categories.some((c) => c === category) ? category : "All";
  const visible = selected === "All" ? list : list.filter((i) => keyFor(i) === selected);
  const viewerIndex = viewer ? visible.findIndex((i) => i.attachment.id === viewer) : -1;
  const summary = doc.importSummary;
  if (!inventory || !scope || !usage)
    return (
      <button type="button" className="btn" onClick={() => setScreen("conversation")}>
        Back to conversation
      </button>
    );
  const total = tab === "Links" ? links.length : tab === "Unused files" ? usage.unreferenced.length : visible.length;
  const heading = {
    Links: "Links",
    Documents: "Documents",
    Linked: "Linked",
    "Review attachments": "Review",
    "Your links": "Your links",
    "Unused files": "Unused",
  };
  const numbers = {
    Links: links.length,
    Documents: documents.length,
    Linked: linked.length,
    "Review attachments": items.length,
    "Your links": choices.length,
    "Unused files": usage.unreferenced.length,
  };
  return (
    <div className="reader-secondary flex h-full min-h-0 flex-col text-[14px] text-[var(--text)]">
      <header className="safe-top flex-none border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-3 py-2">
          <button
            type="button"
            className="icon-btn"
            aria-label="Back to conversation"
            onClick={() => setScreen("conversation")}
          >
            <IconArrowLeft className="back-arrow" size={20} /><IconChevronLeft className="back-chevron" size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-semibold">Media, links and documents</h1>
            <p className="hint truncate">
              {doc.title} · {linked.length} linked · {items.length - linked.length} unresolved
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-outline" aria-expanded={counts} onClick={() => setCounts(!counts)}>
            Counts
          </button>
        </div>
        <nav aria-label="Attachment views" className="mx-auto grid max-w-4xl grid-cols-3 sm:grid-cols-6">
          {tabs.map((t) => (
            <button
              type="button"
              aria-label={`${heading[t]} ${numbers[t]}${t===heading[t]?"":" · "+t}`}
              aria-pressed={tab === t}
              key={t}
              className="min-h-11 flex-1 border-b-2 border-transparent text-[12px] font-semibold text-[var(--text-3)] aria-pressed:border-[var(--brand)] aria-pressed:text-[var(--brand)]"
              onClick={() => {
                setTab(t);
                setCategory("All");
                setLimit(pageSize);
                setCounts(false);
              }}
            >
              {heading[t]} <span className="tabular-nums">{numbers[t]}</span>
            </button>
          ))}
        </nav>
      </header>
      <div ref={container} data-gallery-scroll="" onScroll={e=>{position.current=e.currentTarget.scrollTop}} className="thin-scroll min-h-0 flex-1 overflow-y-auto" key={tab + counts}>
        <div className="mx-auto max-w-4xl space-y-3 px-3 pb-12 pt-4">
          {counts ? (
            <section aria-label="Attachment counts" className="card space-y-2 p-3">
              <p>
                <strong>This chat</strong> · {summary.attachmentsLinked} linked ({summary.attachmentsUnsupported} without
                preview) · {summary.attachmentsOmitted} omitted · {summary.attachmentsMissing} missing ·{" "}
                {summary.attachmentsAmbiguous} ambiguous
              </p>
              <p>
                <strong>Whole archive</strong> · {usage.used} distinct files used · {usage.candidates.length} pending ·{" "}
                {usage.unreferenced.length} unused
              </p>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => saveCounts(diagnosticsText(conversations, inventory))}
              >
                Download counts only
              </button>
              <p className="hint">The summary leaves out messages, names, dates and file paths.</p>
            </section>
          ) : null}
          {tab === "Links" ? (
            <>
              <p className="hint">Opening an address leaves the reader. Use View message to stay here.</p>
              {links.slice(0, limit).map(({ text, sequence }, i) => (
                <article key={i} className="card flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <AddressLink text={text} />
                    <span className="hint mt-1 block truncate">
                      Record {sequence + 1} · {doc.messages[sequence].senderName ?? "System"} ·{" "}
                      {doc.messages[sequence].rawTimestamp}
                    </span>
                  </div>
                  <button className="btn btn-sm btn-outline" type="button"
                    onClick={() => go(doc.messages[sequence].id)}>
                    View message
                  </button>
                </article>
              ))}
            </>
          ) : tab === "Documents" ? (
            <>
              {documents.slice(0, limit).map(({ record, attachment: a, entry, messageId }) => (
                <article className="card flex items-center gap-2 p-3" key={a.id}>
                  <CategoryGlyph category="document" size={22} />
                  <button type="button" onClick={() => go(messageId)} className="min-w-0 flex-1 text-left">
                    <span dir="auto" className="block wrap-anywhere font-semibold">
                      {a.filename || entry?.name || "Document"}
                    </span>
                    <span className="hint">
                      Record {record} · {linkLabel(a) || labels[a.status]} · View message
                    </span>
                  </button>
                  {entry ? <DownloadOriginal compact entry={entry} /> : null}
                </article>
              ))}
            </>
          ) : tab === "Unused files" ? (
            <>
              <p className="hint">
                These files belong to the whole archive. Files already used by any chat or awaiting a choice are excluded.
              </p>
              {usage.unreferenced.slice(0, limit).map((f) => (
                <div className="card flex items-center gap-3 p-3" key={f.id}>
                  <div className="w-16 shrink-0">
                    <Thumbnail entry={f} />
                  </div>
                  <div className="min-w-0">
                    <p dir="auto" className="mb-1 break-all">
                      {f.path}
                    </p>
                    <DownloadOriginal entry={f} />
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              {tab !== "Linked" ? (
                <div>
                  <h2 className="text-[16px] font-semibold">{tab}</h2>
                  <p className="hint">
                    Links last for this session. You can undo them in Your links. Replacing companion files resets your choices.
                  </p>
                </div>
              ) : null}
              {categories.length > 1 ? (
                <div className="thin-scroll flex gap-2 overflow-x-auto pb-1">
                  {["All", ...categories].map((c) => (
                    <button
                      type="button"
                      key={c}
                      aria-pressed={selected === c}
                      className={selected === c ? "chip chip-on min-h-9" : "chip min-h-9"}
                      onClick={() => {
                        setCategory(c);
                        setLimit(pageSize);
                      }}
                    >
                      {c.charAt(0).toUpperCase() + c.slice(1)}{" "}
                      <span className="opacity-80">{totals.get(c) ?? list.length}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {tab === "Linked" ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {visible.slice(0, limit).map(({ entry, attachment: a }) => (
                    <button
                      type="button"
                      key={a.id}
                      className="min-w-0 text-start"
                      onClick={() => setViewer(a.id)}
                    >
                      <span className="sr-only">Open </span>
                      <Thumbnail entry={entry} />
                      <p className="mt-1 truncate" dir="auto">
                        {entry?.name}
                      </p>
                      <p className="hint">{linkLabel(a) || labels[a.status]}</p>
                    </button>
                  ))}
                </div>
              ) : (
                visible
                  .slice(0, limit)
                  .map((item) => (
                    <ReviewCard
                      focus={focus === item.attachment.id}
                      record={item.record}
                      caption={item.caption}
                      key={item.attachment.id}
                      docId={doc.id}
                      attachment={item.attachment}
                      entry={item.entry}
                      files={scope.entries}
                      go={() => go(item.messageId)}
                    />
                  ))
              )}
            </>
          )}
          {!total ? (
            <p className="hint">
              {tab === "Linked" ? "No linked media. Open Review to check missing or omitted items." : "No files in this view."}
            </p>
          ) : null}
          {total > limit ? (
            <button type="button" className="btn btn-outline" onClick={() => setLimit(limit + pageSize)}>
              Show more
            </button>
          ) : null}
        </div>
      </div>
      {viewerIndex >= 0 ? (
        <MediaViewer
          items={visible}
          index={viewerIndex}
          onIndex={(i) => setViewer(visible[i].attachment.id)}
          onClose={() => setViewer(null)}
          onGoToMessage={go}
        />
      ) : null}
    </div>
  );
}
