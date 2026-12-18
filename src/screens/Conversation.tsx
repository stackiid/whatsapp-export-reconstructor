import { OriginalLines } from "@/components/TranscriptReview";
import { CompanionPicker } from "@/components/SourceControls";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { buildDayBuckets, formatDayLabel } from "@/core/search";
import { hasMark, marksFor, messageReference, type MarkKind } from "@/core/marks";
import { copyText } from "@/utils/clipboard";
import type { ChatMessage } from "@/core/types";
import { accentFor, MediaViewer, MessageRow, type ViewerItem } from "@/components/messages";
import {
  IconAlert,
  IconArrowLeft,
  IconCalendar,
  IconChart,
  IconChevronDown,
  IconDoc,
  IconMedia,
  IconInfo,
  IconSearch,
  IconUsers,
} from "@/components/icons";
import { Callout, Divider, KeyValue, Sheet } from "@/components/ui";

const CHUNK = 80;

export default function Conversation() {
  const doc = useActiveDoc();
  const entriesById = useApp((s) => s.entriesById);
  const meId = useApp((s) => s.meId);
  const setMe = useApp((s) => s.setMe);
  const heldMarks = useApp(s => s.heldMarks);
  const setScreen = useApp((s) => s.setScreen);
  const focusMessageId = useApp((s) => s.focusMessageId);
  const setFocusMessage = useApp((s) => s.setFocusMessage);
  const flashMessageId = useApp((s) => s.flashMessageId);
  const selectMode = useApp((s) => s.selectMode);
  const toggleSelectMode = useApp((s) => s.toggleSelectMode);
  const selectedIds = useApp((s) => s.selectedIds);
  const toggleSelected = useApp((s) => s.toggleSelected);
  const clearSelection = useApp((s) => s.clearSelection);
  const viewerAttachmentId = useApp((s) => s.viewerAttachmentId);
  const setViewer = useApp((s) => s.setViewer);
  const conversations = useApp((s) => s.conversations);
  const marks = useApp((s) => s.marks);
  const toggleMarkOn = useApp((s) => s.toggleMarkOn);
  const redactMessageIds = useApp((s) => s.redactMessageIds);
  const toggleRedactMessage = useApp((s) => s.toggleRedactMessage);
  const setReadingPosition = useApp((s) => s.setReadingPosition);
  const storageMode = useApp((s) => s.activeArchiveId && s.activeArchiveId === s.persistedArchiveId ? "indexeddb" : "memory");
  const readerHighlight = useApp((s) => s.readerHighlight);
  const setReaderHighlight = useApp((s) => s.setReaderHighlight);
  const setToast = useApp((s) => s.setToast);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [limit, setLimit] = useState(CHUNK);
  const [currentDay, setCurrentDay] = useState<string | null>(null);
  const [daySheet, setDaySheet] = useState(false);
  const [infoSheet, setInfoSheet] = useState(false);
  const [peopleSheet, setPeopleSheet] = useState(false);
  const [meDismissed, setMeDismissed] = useState(false);
  const [actionsFor, setActionsFor] = useState<ChatMessage | null>(null);
  const [markedSheet, setMarkedSheet] = useState(false);
  const [markedTab, setMarkedTab] = useState<MarkKind>("pin");
  const [resumeDismissed, setResumeDismissed] = useState<string | null>(null);

  const messages = doc?.messages ?? [];
  const buckets = useMemo(() => (doc ? buildDayBuckets(doc.messages) : []), [doc]);

  const focusIndex = useMemo(
    () => (focusMessageId ? messages.findIndex((m) => m.id === focusMessageId) : -1),
    [focusMessageId, messages],
  );

  // Make sure a searched-for message is actually rendered before scrolling to it.
  useEffect(() => {
    if (focusIndex >= 0) setLimit((current) => Math.max(current, focusIndex + 40));
  }, [focusIndex]);

  useEffect(() => {
    if (focusIndex < 0) return;
    const message = messages[focusIndex];
    const timer = window.setTimeout(() => {
      const node = document.getElementById(`msg-${message.id}`);
      node?.scrollIntoView({ block: "center", behavior: "smooth" });
      window.setTimeout(() => setFocusMessage(null), 1800);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusIndex, messages, setFocusMessage]);

  useEffect(() => {
    setLimit(CHUNK);
    setCurrentDay(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [doc?.id]);

  const grow = useCallback(() => {
    setLimit((current) => {
      if (current >= messages.length) return current;
      return Math.min(messages.length, current + CHUNK * 2);
    });
  }, [messages.length]);

  useEffect(() => {
    const node = sentinelRef.current;
    const root = scrollRef.current;
    if (!node || !root) return;
    if (typeof IntersectionObserver === "undefined") {
      setLimit(messages.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) grow();
      },
      { root, rootMargin: "1400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [grow, messages.length]);

  // Track the day currently at the top of the viewport.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const separators = root.querySelectorAll<HTMLElement>("[data-day]");
    if (separators.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .map((e) => (e.target as HTMLElement).dataset.day)
          .filter(Boolean) as string[];
        if (visible.length > 0) setCurrentDay(visible[0]);
      },
      { root, rootMargin: "0px 0px -75% 0px", threshold: 0 },
    );
    separators.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [limit, doc?.id]);

  // Reading position: saved only when the user opted into local persistence (the store enforces this too).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !doc || storageMode !== "indexeddb") return;
    let timer: number | undefined;
    const save = () => {
      const rootTop = root.getBoundingClientRect().top;
      const rows = root.querySelectorAll<HTMLElement>('[id^="msg-"]');
      for (const row of rows) {
        if (row.getBoundingClientRect().bottom > rootTop + 8) {
          setReadingPosition(row.id.slice(4));
          return;
        }
      }
    };
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 600);
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener("scroll", onScroll);
    };
  }, [doc, storageMode, setReadingPosition]);

  const viewerItems = useMemo<ViewerItem[]>(() => {
    if (!doc) return [];
    const items: ViewerItem[] = [];
    for (const message of doc.messages) {
      for (const attachment of message.attachments) {
        if (!attachment.entryId) continue;
        items.push({ attachment, entry: attachment.entryId ? entriesById.get(attachment.entryId) : undefined, messageId: message.id });
      }
    }
    return items;
  }, [doc, entriesById]);

  const viewerIndex = viewerItems.findIndex((item) => item.attachment.id === viewerAttachmentId);

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconDoc size={24} />
        <h1 className="mt-3 text-[20px]">No conversation is loaded</h1>
        <p className="mt-2 text-[14px] text-[var(--text-3)]">Import a WhatsApp export to reconstruct it here.</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
          Go to import
        </button>
      </div>
    );
  }

  const docMarks = marksFor(marks, doc.id);
  const messageById = { get: (id: string) => messages.find((m) => m.id === id) };
  const resumeId = docMarks.readingPosition;
  const resumeIndex = resumeId ? messages.findIndex((m) => m.id === resumeId) : -1;
  const showResume = resumeIndex > CHUNK / 2 && resumeDismissed !== doc.id && focusMessageId === null && limit <= CHUNK;
  const markedCount = docMarks.pins.length + docMarks.favorites.length + docMarks.bookmarks.length;
  const jumpTo = (id: string) => setFocusMessage(id);
  const copy = async (text: string, what: string) => {
    const ok = await copyText(text);
    setToast({ text: ok ? `${what} copied` : "Copy was blocked by the browser. Select the text manually instead.", tone: ok ? "ok" : "warn" });
  };
  const shown = messages.slice(0, limit);
  const diagnosticCount = messages.reduce((sum, m) => sum + m.diagnostics.length, 0);

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* ------------------------------------------------------------ header */}
      <header className="z-20 flex-none border-b border-[var(--line)] bg-[var(--surface)] safe-top">
        <div className="mx-auto flex max-w-[1120px] items-center gap-2 px-2.5 py-2">
          {conversations.length > 1 ? (
            <button type="button" className="icon-btn" onClick={() => setScreen("library")} aria-label="Back to conversation library">
              <IconArrowLeft />
            </button>
          ) : null}
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[var(--radius)] px-1.5 py-1 text-left transition-colors hover:bg-[var(--surface-2)]"
            onClick={() => setPeopleSheet(true)}
            aria-label="Conversation details and participants"
          >
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-ink)]">
              {doc.kind === "group" ? <IconUsers size={20} /> : <IconDoc size={20} />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold leading-tight">{doc.title}</span>
              <span className="block truncate text-[12px] text-[var(--text-3)]">
                {doc.kind === "group" ? `${doc.participants.length} participants` : doc.participants.map((p) => p.displayName).join(", ").slice(0, 46) || "participants unknown"}
                {doc.importSummary.attachmentsLinked > 0 ? ` · ${doc.importSummary.attachmentsLinked} media` : ""}
              </span>
            </span>
          </button>
          <div className="flex flex-none items-center gap-0.5">
            <button type="button" className="icon-btn" onClick={() => setScreen("search")} aria-label="Search this conversation">
              <IconSearch />
            </button>
            <button type="button" className="icon-btn" onClick={() => setScreen("analytics")} aria-label="Open analytics">
              <IconChart />
            </button>
            <button type="button" className="icon-btn" onClick={() => setScreen("gallery")} aria-label="Open media gallery">
              <IconMedia />
            </button>
            <button type="button" className="icon-btn" onClick={() => setScreen("export")} aria-label="Export conversation">
              <IconDoc />
            </button>
            <button type="button" className="icon-btn" onClick={() => setInfoSheet(true)} aria-label="Conversation information and diagnostics">
              <IconInfo />
            </button>
          </div>
        </div>
      </header>

      {/* --------------------------------------------------------- alignment */}
      {doc.participants.length > 0 && meId === undefined && !meDismissed ? (
        <div className="flex-none border-b border-[var(--line)] bg-[var(--brand-soft)] px-3 py-2">
          <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-[var(--brand-ink)]">Which participant are you?</span>
            <span className="hidden text-[12px] text-[var(--text-3)] sm:inline">Exports do not say which side is yours, so alignment is your choice.</span>
            <span className="ml-auto flex flex-wrap gap-1.5">
              {doc.participants.slice(0, 4).map((p) => (
                <button key={p.id} type="button" className="chip" onClick={() => setMe(p.id)}>
                  {p.displayName.length > 18 ? `${p.displayName.slice(0, 17)}…` : p.displayName}
                </button>
              ))}
              <button type="button" className="chip chip-static" onClick={() => setMeDismissed(true)} aria-label="Dismiss">
                Keep all on the left
              </button>
            </span>
          </div>
        </div>
      ) : null}

      {showResume ? (
        <div className="flex-none border-b border-[var(--line)] bg-[var(--surface-2)] px-3 py-2" role="status">
          <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-2 text-[12px]">
            <span>You stopped reading around record {resumeIndex + 1} of {messages.length.toLocaleString()}.</span>
            <button type="button" className="btn btn-sm btn-primary ml-auto" onClick={() => jumpTo(resumeId!)}>
              Resume reading
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setResumeDismissed(doc.id)}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {readerHighlight.length > 0 ? (
        <div className="flex-none border-b border-[var(--line)] bg-[var(--brand-soft)] px-3 py-1.5" role="status">
          <div className="mx-auto flex max-w-[1120px] items-center gap-2 text-[12px]">
            <span className="min-w-0 truncate">Highlighting search matches: {readerHighlight.join(", ")}</span>
            <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => setReaderHighlight([])}>
              Clear highlight
            </button>
          </div>
        </div>
      ) : null}

      {selectMode ? (
        <div className="flex-none border-b border-[var(--line)] bg-[var(--surface-2)] px-3 py-2">
          <div className="mx-auto flex max-w-[1120px] items-center gap-2">
            <span className="text-[12px] font-semibold tabular-nums">{selectedIds.length} selected</span>
            <button type="button" className="btn btn-sm btn-primary ml-auto" disabled={selectedIds.length === 0} onClick={() => setScreen("export")}>
              Export selected
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={clearSelection}>
              Clear
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={toggleSelectMode}>
              Done
            </button>
          </div>
        </div>
      ) : null}

      {/* -------------------------------------------------------------- list */}
      <div ref={scrollRef} className="wallpaper thin-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {currentDay ? (
          <div className="pointer-events-none sticky top-2 z-10 flex justify-center">
            <button type="button" className="date-chip pointer-events-auto" onClick={() => setDaySheet(true)} aria-label="Jump to another date">
              {formatDayLabel(currentDay)}
            </button>
          </div>
        ) : null}

        <div className="mx-auto max-w-[1120px] py-3">
          <div className="mb-3 flex justify-center px-3">
            <div className="system-chip max-w-[540px]">
              Exports contain no read receipts, reactions or delivery states, so none are shown. {messages.length.toLocaleString()} records reconstructed
              from {doc.importSummary.sourceFileName}.
              {doc.historyScope === "partial" ? <strong> Partial history.</strong> : null}
              {heldMarks[doc.id] ? <strong> Earlier marks need review.</strong> : null}
              {doc.importSummary.unresolvedDates || doc.importSummary.skippedLines || heldMarks[doc.id] ?
                <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setScreen("review")}>Review transcript</button> : null}
              {doc.sourceArchiveId ? <CompanionPicker id={doc.sourceArchiveId} /> : null}
            </div>
          </div>

          {shown.map((message, index) => {
            const previous = index > 0 ? shown[index - 1] : undefined;
            const day = message.timestampIso ? message.timestampIso.slice(0, 10) : null;
            const previousDay = previous?.timestampIso ? previous.timestampIso.slice(0, 10) : null;
            const showSeparator = day !== null && day !== previousDay;
            const isMine = meId !== undefined && message.senderId === meId;
            const previousSender = previous?.senderId;
            const showSender = Boolean(message.senderName) && (doc.kind === "group" || message.senderId !== previousSender);
            return (
              <div key={message.id}>
                {showSeparator ? (
                  <div data-day={day} className="my-3 flex justify-center px-3">
                    <span className="date-chip">{formatDayLabel(day)}</span>
                  </div>
                ) : null}
                <MessageRow
                  message={message}
                  isMine={isMine}
                  showSender={Boolean(showSender)}
                  accent={accentFor(message.senderId, doc.participants)}
                  entriesById={entriesById}
                  flash={flashMessageId === message.id}
                  selectMode={selectMode}
                  selected={selectedIds.includes(message.id)}
                  onToggleSelect={() => toggleSelected(message.id)}
                  onOpenViewer={(attachmentId) => setViewer(attachmentId)}
                  marks={{ bookmark: docMarks.bookmarks.includes(message.id), favorite: docMarks.favorites.includes(message.id), pin: docMarks.pins.includes(message.id) }}
                  onOpenActions={() => setActionsFor(message)}
                  highlightTerms={readerHighlight}
                />
              </div>
            );
          })}

          <div ref={sentinelRef} className="h-4" />
          {limit < messages.length ? (
            <div className="flex justify-center py-4">
              <button type="button" className="btn btn-outline btn-sm" onClick={grow}>
                <IconChevronDown size={16} /> Load {Math.min(CHUNK * 2, messages.length - limit).toLocaleString()} more of{" "}
                {(messages.length - limit).toLocaleString()} remaining
              </button>
            </div>
          ) : null}
          {messages.length === 0 ? (
            <div className="px-4 py-10">
              <Callout tone="warn" title="No records were reconstructed">
                The text file was found but no line matched a WhatsApp timestamp header. Check the platform and date convention in Import review and
                re-parse.
              </Callout>
            </div>
          ) : null}
        </div>
      </div>

      {/* ------------------------------------------------------- jump / select */}
      <div className="flex-none border-t border-[var(--line)] bg-[var(--surface)]" role="group" aria-label="Conversation controls">
        <div className="mx-auto flex max-w-[1120px] items-center justify-evenly sm:justify-end sm:gap-3 sm:px-3">
          {markedCount > 0 ? (
            <button type="button" className="min-h-11 px-1 text-[12px] font-semibold text-[var(--brand)] sm:px-3 sm:text-[14px]" onClick={() => setMarkedSheet(true)}>
              Marked ({markedCount})
            </button>
          ) : null}
          <div className="contents">
            <button
              type="button"
              className="min-h-11 px-1 text-[12px] font-semibold text-[var(--brand)] sm:px-3 sm:text-[14px]"
              onClick={() => {
                setLimit(CHUNK);
                scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              First message
            </button>
            <button
              type="button"
              className="min-h-11 px-1 text-[12px] font-semibold text-[var(--brand)] sm:px-3 sm:text-[14px]"
              onClick={() => {
                setLimit(messages.length);
                requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }));
              }}
            >
              Latest
            </button>
          </div>
          {!selectMode ? (
            <button type="button" className="min-h-11 px-1 text-[12px] font-semibold text-[var(--brand)] sm:px-3 sm:text-[14px]" onClick={toggleSelectMode}>
              Select messages
            </button>
          ) : null}
        </div>
      </div>

      {/* ------------------------------------------------------ message actions */}
      <Sheet open={actionsFor !== null} onClose={() => setActionsFor(null)} title="Message actions" description={actionsFor ? `${actionsFor.senderName ?? "System event"} · ${actionsFor.timestampIso ? actionsFor.timestampIso.slice(0, 16).replace("T", " ") : actionsFor.rawTimestamp}` : undefined}>
        {actionsFor ? (
          <div className="space-y-2">
            <p className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] px-3 py-2 text-[12px] text-[var(--text-2)]">{messageExcerpt(actionsFor, 200) || "(no text)"}</p>
            <OriginalLines doc={doc} message={actionsFor} />
            <div className="grid gap-2 sm:grid-cols-2">
              {(["pin", "favorite", "bookmark"] as const).map((kind) => {
                const on = hasMark(marks, doc.id, kind, actionsFor.id);
                const label = kind === "pin" ? "Pin" : kind === "favorite" ? "Favorite" : "Bookmark";
                return (
                  <button key={kind} type="button" className="btn btn-outline" aria-pressed={on} onClick={() => toggleMarkOn(kind, actionsFor.id)}>
                    {on ? `Remove ${label.toLowerCase()}` : label}
                  </button>
                );
              })}
              <button type="button" className="btn btn-outline" onClick={() => void copy(actionsFor.body, "Message text")}>
                Copy text
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void copy(`[${actionsFor.rawTimestamp || actionsFor.timestampIso || "undated"}] ${actionsFor.senderName ?? "system"}: ${actionsFor.body}`, "Message with sender and time")}
              >
                Copy with sender and time
              </button>
              <button type="button" className="btn btn-outline" onClick={() => void copy(messageReference(doc.id, actionsFor.id), "Local reference")}>
                Copy local reference
              </button>
              <button type="button" className="btn btn-outline" aria-pressed={redactMessageIds.includes(actionsFor.id)} onClick={() => toggleRedactMessage(actionsFor.id)}>
                {redactMessageIds.includes(actionsFor.id) ? "Keep text in exports" : "Remove text in redacted exports"}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  if (!selectMode) toggleSelectMode();
                  if (!selectedIds.includes(actionsFor.id)) toggleSelected(actionsFor.id);
                  setActionsFor(null);
                }}
              >
                Select for export
              </button>
            </div>
            <p className="text-[12px] text-[var(--text-3)]">
              The local reference is generated by this app ({actionsFor.id}). It is not a WhatsApp message id and only identifies this record inside this imported archive. Marks live in memory
              {storageMode === "indexeddb" ? " and in this browser's storage (not encrypted)" : " and disappear when you close the tab"}.
            </p>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={markedSheet} onClose={() => setMarkedSheet(false)} title="Marked messages" description="Pinned, favorite and bookmarked records in this conversation">
        <div className="space-y-3">
          <div className="flex gap-2" role="group" aria-label="Mark type">
            {(["pin", "favorite", "bookmark"] as const).map((kind) => {
              const count = kind === "pin" ? docMarks.pins.length : kind === "favorite" ? docMarks.favorites.length : docMarks.bookmarks.length;
              return (
                <button key={kind} type="button" className="chip" aria-pressed={markedTab === kind} onClick={() => setMarkedTab(kind)}>
                  {kind === "pin" ? "Pinned" : kind === "favorite" ? "Favorites" : "Bookmarks"} ({count})
                </button>
              );
            })}
          </div>
          <ul className="space-y-1.5">
            {(markedTab === "pin" ? docMarks.pins : markedTab === "favorite" ? docMarks.favorites : docMarks.bookmarks).map((id) => {
              const m = messageById.get(id);
              if (!m) return null;
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--line)] px-3 py-2 text-left hover:bg-[var(--surface-2)]"
                    onClick={() => {
                      setMarkedSheet(false);
                      jumpTo(id);
                    }}
                  >
                    <span className="block text-[12px] text-[var(--text-3)]">
                      {m.senderName ?? "System"} · {m.timestampIso ? m.timestampIso.slice(0, 16).replace("T", " ") : m.rawTimestamp}
                    </span>
                    <span className="block text-[14px]">{messageExcerpt(m, 140) || "(no text)"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Sheet>

      {/* -------------------------------------------------------------- day nav */}
      <Sheet open={daySheet} onClose={() => setDaySheet(false)} title="Jump to date" description={`${buckets.length} distinct days in this export`}>
        <ul className="space-y-1">
          {buckets.map((bucket) => (
            <li key={bucket.key}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-left transition-colors hover:bg-[var(--surface-2)]"
                onClick={() => {
                  const target = doc.messages[bucket.firstSequence];
                  setDaySheet(false);
                  setFocusMessage(target.id);
                }}
              >
                <span className="text-[14px] font-semibold">{bucket.label}</span>
                <span className="text-[12px] tabular-nums text-[var(--text-3)]">{bucket.count} records</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      {/* ------------------------------------------------------- participants */}
      <Sheet open={peopleSheet} onClose={() => setPeopleSheet(false)} title="Participants" description="Names exactly as they appear in the export">
        <ul className="space-y-2">
          {doc.participants.map((participant) => (
            <li key={participant.id} className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--line)] px-3 py-2.5">
              <span
                className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-[14px] font-semibold text-white"
                style={{ background: accentFor(participant.id, doc.participants) }}
                aria-hidden="true"
              >
                {participant.displayName.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{participant.displayName}</span>
                <span className="block text-[12px] tabular-nums text-[var(--text-3)]">
                  {participant.messageCount.toLocaleString()} messages · first seen at record #{(participant.firstSeenSequence ?? 0) + 1}
                </span>
              </span>
              <button
                type="button"
                className={cn("chip", meId === participant.id && "chip-on")}
                aria-pressed={meId === participant.id}
                onClick={() => setMe(meId === participant.id ? undefined : participant.id)}
              >
                {meId === participant.id ? "This is you" : "This is me"}
              </button>
            </li>
          ))}
          {doc.participants.length === 0 ? (
            <li className="text-[14px] text-[var(--text-3)]">
              No sender names were present in this export. All records are shown on the left with no attribution, because none exists in the source.
            </li>
          ) : null}
        </ul>
        <Divider />
        <KeyValue
          items={[
            ["Conversation type", doc.kind === "group" ? "Group" : doc.kind === "direct" ? "One-to-one" : "Not determinable"],
            ["Kind evidence", doc.kind === "group" ? "Group events or more than two senders" : "Two or fewer senders, no group events"],
            ["Source file", doc.importSummary.sourceFileName],
          ]}
        />
      </Sheet>

      {/* --------------------------------------------------------------- info */}
      <Sheet open={infoSheet} onClose={() => setInfoSheet(false)} title="Reconstruction details" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Tile label="Records" value={messages.length.toLocaleString()} />
            <Tile label="System events" value={doc.importSummary.systemEventCount.toLocaleString()} />
            <Tile label="Multiline" value={doc.importSummary.multilineCount.toLocaleString()} />
            <Tile label="Media linked" value={doc.importSummary.attachmentsLinked.toLocaleString()} tone="ok" />
            <Tile label="Omitted by export" value={doc.importSummary.attachmentsOmitted.toLocaleString()} tone="muted" />
            <Tile label="Media missing" value={doc.importSummary.attachmentsMissing.toLocaleString()} tone={doc.importSummary.attachmentsMissing ? "warn" : "muted"} />
            <Tile label="Ambiguous" value={doc.importSummary.attachmentsAmbiguous.toLocaleString()} tone={doc.importSummary.attachmentsAmbiguous ? "warn" : "muted"} />
            <Tile label="Unsupported" value={doc.importSummary.attachmentsUnsupported.toLocaleString()} tone={doc.importSummary.attachmentsUnsupported ? "warn" : "muted"} />
            <Tile label="Unparsed lines" value={doc.importSummary.skippedLines.toLocaleString()} tone={doc.importSummary.skippedLines ? "danger" : "muted"} />
            <Tile label="Message notes" value={diagnosticCount.toLocaleString()} tone="muted" />
          </div>

          <div>
            <span className="label">Detection</span>
            <KeyValue
              items={[
                ["Platform", `${doc.sourcePlatform} (confidence ${doc.detection.platformConfidence})`],
                ["Date convention", `${doc.dateConvention} · ${doc.detection.dateState}`],
                ["Clock", doc.detection.clock],
                ["Encoding", doc.importSummary.encoding],
                ["Boundary pattern", doc.detection.boundaryPatternId],
                ["Parse time", `${doc.importSummary.parseDurationMs.toLocaleString()} ms`],
              ]}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setInfoSheet(false); setScreen("review"); }}>
              <IconCalendar size={16} /> Review detection & inventory
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setInfoSheet(false); setDaySheet(true); }}>
              <IconCalendar size={16} /> Jump to date
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setInfoSheet(false); setScreen("settings"); }}>
              <IconInfo size={16} /> Settings
            </button>
          </div>

          {doc.importSummary.diagnostics.length > 0 ? (
            <div>
              <span className="label">Diagnostics recorded while reconstructing</span>
              <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {doc.importSummary.diagnostics.map((d, i) => (
                  <li key={i} className="flex gap-2 text-[12px] leading-snug text-[var(--text-2)]">
                    <span className="mt-[3px] flex-none text-[var(--warn)]">
                      <IconAlert size={16} />
                    </span>
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Callout tone="ok" title="No diagnostics">
              Every line in this export produced a record with no ambiguity flagged.
            </Callout>
          )}
        </div>
      </Sheet>

      {viewerIndex >= 0 ? (
        <MediaViewer
          items={viewerItems}
          index={viewerIndex}
          onIndex={(next) => setViewer(viewerItems[next].attachment.id)}
          onClose={() => setViewer(null)}
          onGoToMessage={(messageId) => {
            setViewer(null);
            setFocusMessage(messageId);
          }}
        />
      ) : null}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "danger" | "muted" }) {
  const toneClass =
    tone === "ok" ? "text-[var(--ok)]" : tone === "warn" ? "text-[var(--warn)]" : tone === "danger" ? "text-[var(--danger)]" : tone === "muted" ? "text-[var(--text-3)]" : "text-[var(--text)]";
  return (
    <div className="panel px-3 py-2">
      <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-3)]">{label}</div>
      <div className={cn("mt-0.5 text-[16px] font-semibold tabular-nums leading-tight", toneClass)} style={{ fontFamily: "var(--font-display)" }}>
        {value}
      </div>
    </div>
  );
}

export function messageExcerpt(message: ChatMessage, length = 120): string {
  const body = message.body.replace(/\s+/g, " ").trim();
  if (body.length <= length) return body;
  return `${body.slice(0, length)}…`;
}
