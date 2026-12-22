import { participantMatches } from "@/core/participants";
import { ReaderPreferences } from "@/components/ReaderPreferences";
import { grouped, resolveStyle } from "@/core/reader";
import {
  IconBookmark,
  IconGear,
  IconAnglesDown,
  IconChevronLeft,
  IconMore,
  IconOverflow,
  IconCopy,
  IconClose,
} from "@/components/icons";
import { OriginalLines } from "@/components/TranscriptReview";
import { CompanionPicker } from "@/components/SourceControls";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useActiveIndex, useApp } from "@/store";
import { formatDayLabel } from "@/core/search";
import { indexMarks, hasMark, marksFor, messageReference, type MarkKind } from "@/core/marks";
import { copyText } from "@/utils/clipboard";
import type { ChatMessage } from "@/core/types";
import { accentFor, MediaViewer, MessageRow, type ViewerItem } from "@/components/messages";
import {
  IconAlert,
  IconArrowLeft,
  IconCalendar,
  IconChart,
  IconDoc,
  IconMedia,
  IconInfo,
  IconSearch,
  IconUser,
  IconUsers,
} from "@/components/icons";
import { Callout, Divider, KeyValue, Sheet } from "@/components/ui";

import { WINDOW_SIZE } from "@/core/workspace";
import { useReaderWindow } from "./useReaderWindow";
import { ActivityCalendar } from "./ActivityCalendar";

export default function Conversation() {
  const id = useApp((s) => s.activeConversationId);
  const context = useApp((s) => s.searchView.inContext);
  return <Reader key={id + String(context)} />;
}

function Reader() {
  const doc = useActiveDoc();
  const darkSurface = useApp((s) => s.theme === "dark");
  const entriesById = useApp((s) => s.entriesById);
  const meId = useApp((s) => s.meId);
  const setMe = useApp((s) => s.setMe);
  const heldMarks = useApp((s) => s.heldMarks);
  const setScreen = useApp((s) => s.setScreen);
  const search = useApp((s) => s.searchView);
  const reading = useApp((s) => s.screen === "conversation");
  const openMatch = useApp((s) => s.openMatch);
  const index = useActiveIndex();
  const style = useApp((s) =>
    resolveStyle(s.appearance, globalThis.navigator?.userAgent, globalThis.navigator?.maxTouchPoints),
  );
  const original = useApp((s) => s.originalText);
  const [menu, setMenu] = useState(false);
  const [returning] = useState(() => useApp.getState().previousScreen === "library");
  const [point] = useState(() => (doc ? useApp.getState().anchors[doc.id] : undefined));
  const { scrollRef, start, currentDay, away, goLatest, travelling } = useReaderWindow(doc, index);
  const [record, setRecord] = useState("");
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
  useEffect(() => {
    if (!flashMessageId) return;
    const timer = window.setTimeout(() => setFocusMessage(null), 1700);
    return () => window.clearTimeout(timer);
  }, [flashMessageId, setFocusMessage]);

  const storageMode = useApp((s) =>
    s.activeArchiveId && s.activeArchiveId === s.persistedArchiveId ? "indexeddb" : "memory",
  );
  const readerHighlight = useApp((s) => s.readerHighlight);
  const setReaderHighlight = useApp((s) => s.setReaderHighlight);
  const setToast = useApp((s) => s.setToast);

  const [daySheet, setDaySheet] = useState(false);
  const [infoSheet, setInfoSheet] = useState(false);
  const [peopleSheet, setPeopleSheet] = useState(false);
  const labels = useApp((s) => s.localLabels);
  const [personQuery, setPersonQuery] = useState("");
  const peopleInput = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => {
    if (!peopleSheet || !doc) return [];
    const match = participantMatches(personQuery);
    return doc.participants.filter((person) => match(person.displayName, labels[person.id]));
  }, [peopleSheet, doc, labels, personQuery]);
  const filterPeople = (value: string) => {
    setPersonQuery(value);
    const scroller = peopleInput.current?.closest(".thin-scroll");
    if (scroller) scroller.scrollTop = 0;
  };
  const setLocalLabel = useApp((s) => s.setLocalLabel);
  const meDismissed = useApp((s) => s.keepLeft);
  const [actionsFor, setActionsFor] = useState<ChatMessage | null>(null);
  const [markedSheet, setMarkedSheet] = useState(false);
  const [markedTab, setMarkedTab] = useState<MarkKind>("pin");
  const [resumeDismissed, setResumeDismissed] = useState<string | null>(null);

  const [resumeId] = useState(() => (doc ? (point?.messageId ?? marks[doc.id]?.readingPosition) : undefined));
  const messages = doc?.messages ?? [];
  const days = useMemo(
    () =>
      daySheet && index
        ? [...index.days].map(([key, d]) => ({ key, count: d.count })).sort((a, b) => a.key.localeCompare(b.key))
        : [],
    [daySheet, index],
  );
  const docMarks = useMemo(() => marksFor(marks, doc?.id ?? ""), [marks, doc?.id]);
  const marked = useMemo(() => indexMarks(docMarks), [docMarks]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

  const viewerItems = useMemo<ViewerItem[]>(() => {
    if (!doc || !index || !viewerAttachmentId) return [];
    const items: ViewerItem[] = [];
    for (const position of index.attachments) {
      const message = doc.messages[position];
      for (const attachment of message.attachments) {
        if (!attachment.entryId) continue;
        items.push({
          attachment,
          entry: attachment.entryId ? entriesById.get(attachment.entryId) : undefined,
          messageId: message.id,
        });
      }
    }
    return items;
  }, [doc, index, entriesById, viewerAttachmentId]);

  const viewerIndex = viewerItems.findIndex((item) => item.attachment.id === viewerAttachmentId);

  if (!doc || !index) {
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

  const messageById = { get: (id: string) => messages[index.byId.get(id)?.sequence ?? -1] };
  const resumeIndex = index.byId.get(resumeId ?? "")?.sequence ?? -1;
  const showResume =
    resumeIndex >= 0 && resumeDismissed !== doc.id && (!point || returning) && !search.inContext && !selectMode;
  const markedCount = marked.pin.size + marked.favorite.size + marked.bookmark.size;
  const jumpTo = (id: string) => setFocusMessage(id);
  const copy = async (text: string, what: string) => {
    const ok = await copyText(text);
    setToast({
      text: ok ? `${what} copied` : "Copy was blocked by the browser. Select the text manually instead.",
      tone: ok ? "ok" : "warn",
    });
  };
  const shown = messages.slice(start, start + WINDOW_SIZE);
  if (travelling && start + WINDOW_SIZE < messages.length) {
    shown.push(...messages.slice(Math.max(start + WINDOW_SIZE, messages.length - 32)));
  }
  const diagnosticCount = index.diagnosticCount;

  const copySelection = (context: boolean) => {
    const text = messages
      .filter((m) => selected.has(m.id))
      .map((m) => {
        const body = m.body || m.attachments.map((a) => a.filename).join(", ");
        return context
          ? `[${m.rawTimestamp || m.timestampIso || "undated"}] ${m.senderName ?? "System"}: ${body}`
          : body;
      })
      .join("\n");
    void copy(text, "Selection");
  };
  return (
    <div className="phone-reader relative flex h-full min-h-0 flex-col" data-style={style}>
      <header className="reader-top">
        {selectMode ? (
          <div className="selection-actions" role="group" aria-label="Selected messages">
            <button type="button" aria-label="Done" onClick={toggleSelectMode}>
              <IconClose size={20} />
            </button>
            <strong aria-live="polite">{selectedIds.length} selected</strong>
            <button type="button" onClick={clearSelection}>
              Clear
            </button>
            <button
              type="button"
              title="Copy selection"
              aria-label="Copy selection"
              disabled={!selectedIds.length}
              onClick={() => copySelection(false)}
            >
              <IconCopy size={16} />
            </button>
            <button type="button" disabled={!selectedIds.length} onClick={() => copySelection(true)}>
              Copy with context
            </button>
            <button type="button" disabled={!selectedIds.length} onClick={() => setScreen("export")}>
              Export selected
            </button>
          </div>
        ) : (
          <div className="phone-title">
            <button
              type="button"
              aria-label={conversations.length > 1 ? "Back to conversation library" : "Back to home"}
              onClick={() => setScreen(conversations.length > 1 ? "library" : "landing")}
            >
              {style === "iphone" ? <IconChevronLeft size={20} /> : <IconArrowLeft size={20} />}
            </button>
            <button type="button" className="phone-identity" onClick={() => setPeopleSheet(true)}>
              <span className="sr-only">Conversation details and participants</span>
              <span className="phone-avatar" aria-hidden="true">
                {doc.kind === "group" ? <IconUsers size={20} /> : Array.from(doc.title)[0]?.toUpperCase()}
              </span>
              <span className="min-w-0">
                <bdi title={doc.title} className="block truncate font-semibold">
                  {doc.title}
                </bdi>
                <small className="block truncate">
                  {doc.kind === "group"
                    ? doc.participants.length + " participants"
                    : doc.participants.map((p) => labels[p.id] || p.displayName).join(", ") || "Participants unknown"}
                </small>
              </span>
            </button>
            <button type="button" aria-label="Open analytics" onClick={() => setScreen("analytics")}>
              <IconChart size={16} />
            </button>
            <button
              type="button"
              data-open-tool="gallery"
              aria-label="Open media gallery"
              onClick={() => setScreen("gallery")}
            >
              <IconMedia size={20} />
            </button>
            <button
              type="button"
              aria-label="Conversation options"
              aria-haspopup="dialog"
              onClick={() => setMenu(true)}
            >
              {style === "iphone" ? <IconMore size={20} /> : <IconOverflow size={20} />}
            </button>
          </div>
        )}
      </header>
      {doc.participants.length > 0 &&
      meId === undefined &&
      !meDismissed &&
      !search.inContext &&
      !selectMode &&
      !showResume ? (
        <div className="identity-prompt">
          <button type="button" onClick={() => setPeopleSheet(true)}>
            Which participant are you?
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            title="Keep all on the left"
            onClick={() => useApp.getState().keepAllLeft()}
          >
            <IconClose size={16} />
          </button>
        </div>
      ) : null}
      {showResume ? (
        <div className="identity-prompt" role="status">
          <button
            type="button"
            onClick={() => {
              setResumeDismissed(doc.id);
              jumpTo(resumeId!);
            }}
          >
            Resume reading · Record {(resumeIndex + 1).toLocaleString()}
          </button>
          <button type="button" aria-label="Dismiss resume" onClick={() => setResumeDismissed(doc.id)}>
            <IconClose size={16} />
          </button>
        </div>
      ) : null}
      {reading && search.inContext && search.result ? (
        <nav
          aria-label="Search matches"
          className="match-controls flex flex-none flex-wrap items-center justify-center gap-x-1 border-b border-[var(--line)] bg-[var(--brand-soft)] px-1 py-1 text-[12px]"
        >
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setScreen("search")}>
            Return to results
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={search.cursor <= 0}
            onClick={() => openMatch(search.cursor - 1)}
          >
            Previous
          </button>
          <span aria-live="polite" className="font-semibold tabular-nums">
            {(search.cursor + 1).toLocaleString()} of {search.result.hits.length.toLocaleString()}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={search.cursor + 1 >= search.result.hits.length}
            onClick={() => openMatch(search.cursor + 1)}
          >
            Next
          </button>
          {readerHighlight.length ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReaderHighlight([])}>
              Clear highlight
            </button>
          ) : null}
        </nav>
      ) : reading && readerHighlight.length > 0 ? (
        <div className="flex-none border-b border-[var(--line)] bg-[var(--brand-soft)] px-3 py-1.5" role="status">
          <div className="mx-auto flex max-w-[1120px] items-center gap-2 text-[12px]">
            <span className="min-w-0 truncate">Highlighting search matches: {readerHighlight.join(", ")}</span>
            <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => setReaderHighlight([])}>
              Clear highlight
            </button>
          </div>
        </div>
      ) : null}

      {currentDay ? (
        <div className="sticky-day">
          <button
            type="button"
            onClick={() => setDaySheet(true)}
            aria-label={`Jump to another date · ${formatDayLabel(currentDay)}`}
          >
            {formatDayLabel(currentDay)}
          </button>
        </div>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          data-reader=""
          data-total={messages.length}
          style={{ overflowAnchor: "none" }}
          className="wallpaper thin-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto max-w-[1120px] py-3">
            {start === 0 ? (
              <div data-intro="" className="mb-3 flex justify-center px-3">
                <div className="system-chip max-w-[540px] [overflow-wrap:anywhere]">
                  {messages.length.toLocaleString()} records reconstructed from {doc.importSummary.sourceFileName}.
                  {doc.historyScope === "partial" ? <strong> Partial history.</strong> : null}
                  {heldMarks[doc.id] ? <strong> Earlier marks need review.</strong> : null}
                  {doc.importSummary.unresolvedDates ? <strong> Check date order.</strong> : null}
                  {doc.importSummary.skippedLines ? <strong> Some lines need review.</strong> : null}
                  <div className="mt-2 mb-2">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm min-h-[44px]"
                      onClick={() => setScreen("review")}
                    >
                      Review transcript
                    </button>
                  </div>
                  {doc.sourceArchiveId ? <CompanionPicker id={doc.sourceArchiveId} /> : null}
                </div>
              </div>
            ) : (
              <div className="text-center">
                <button className="date-chip" onClick={() => jumpTo(messages[start - 1].id)}>
                  Earlier messages
                </button>
              </div>
            )}

            {shown.map((message) => {
              const previous = messages[message.sequence - 1];
              const day = message.timestampIso?.slice(0, 10);
              const showSeparator = day && index.dayBreaks.has(message.sequence);
              const isMine = meId !== undefined && message.senderId === meId;
              const groupStart = !grouped(previous, message);
              const groupEnd = !grouped(message, messages[message.sequence + 1]);
              const showSender =
                Boolean(message.senderName) &&
                (groupStart || start === message.sequence) &&
                (doc.kind === "group" || meId === undefined || !!labels[message.senderId ?? ""]);
              return (
                <div
                  key={message.id}
                  className="flow-root"
                  data-current-match={
                    search.inContext &&
                    search.result?.hits[search.cursor]?.messageId === message.id &&
                    search.result?.hits[search.cursor]?.conversationId === doc.id
                      ? true
                      : undefined
                  }
                  data-record={message.sequence + 1}
                >
                  {showSeparator && day ? (
                    <div data-day={day} className="my-3 flex justify-center px-3">
                      <span className="date-chip">{formatDayLabel(day)}</span>
                    </div>
                  ) : null}
                  <MessageRow
                    message={message}
                    isMine={isMine}
                    groupStart={groupStart}
                    groupEnd={groupEnd}
                    original={original}
                    onHold={() => {
                      if (!selectMode) toggleSelectMode();
                      if (!selected.has(message.id)) toggleSelected(message.id);
                    }}
                    showSender={Boolean(showSender)}
                    localLabel={message.senderId ? labels[message.senderId]?.trim() : undefined}
                    accent={accentFor(message.senderId, doc.participants, darkSurface)}
                    entriesById={entriesById}
                    flash={flashMessageId === message.id}
                    selectMode={selectMode}
                    selected={selected.has(message.id)}
                    onToggleSelect={() => toggleSelected(message.id)}
                    onOpenViewer={(attachmentId) => setViewer(attachmentId)}
                    marks={{
                      bookmark: marked.bookmark.has(message.id),
                      favorite: marked.favorite.has(message.id),
                      pin: marked.pin.has(message.id),
                    }}
                    onOpenActions={() => setActionsFor(message)}
                    highlightTerms={readerHighlight}
                  />
                </div>
              );
            })}

            {!travelling && start + WINDOW_SIZE < messages.length ? (
              <div className="text-center">
                <button className="date-chip" onClick={() => jumpTo(messages[start + WINDOW_SIZE].id)}>
                  Later messages
                </button>
              </div>
            ) : null}
            {messages.length === 0 ? (
              <div className="px-4 py-10">
                <Callout tone="warn" title="No records were reconstructed">
                  The text file was found but no line matched a WhatsApp timestamp header. Check the platform and date
                  convention in Import review and re-parse.
                </Callout>
              </div>
            ) : null}
          </div>
        </div>
        {away && messages.length > 0 ? (
          <button
            type="button"
            className="jump-latest"
            disabled={travelling}
            aria-label="Jump to latest message"
            title="Jump to latest message"
            onClick={() => {
              setResumeDismissed(doc.id);
              goLatest();
            }}
          >
            <IconAnglesDown size={16} />
          </button>
        ) : null}
      </div>

      <div className="reader-tools" role="group" aria-label="Conversation controls">
        <button
          type="button"
          data-open-tool="search"
          aria-label="Search this conversation"
          aria-keyshortcuts="Control+Shift+f Meta+Shift+f"
          onClick={() => setScreen("search")}
        >
          <IconSearch size={20} />
          Search
        </button>
        <button type="button" onClick={() => setDaySheet(true)}>
          <IconCalendar size={20} />
          Jump
        </button>
        <button
          type="button"
          onClick={() => {
            setMarkedTab(
              marked.bookmark.size
                ? "bookmark"
                : marked.pin.size
                  ? "pin"
                  : marked.favorite.size
                    ? "favorite"
                    : "bookmark",
            );
            setMarkedSheet(true);
          }}
        >
          <IconBookmark size={16} />
          Saved
          {markedCount > 0 ? (
            <span className="saved-count" aria-hidden="true">
              {marked.count > 99 ? "99+" : marked.count}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          data-open-tool="export"
          aria-label="Export conversation"
          onClick={() => setScreen("export")}
        >
          <IconDoc size={20} />
          Export
        </button>
        <button type="button" aria-label="Settings" onClick={() => setScreen("settings")}>
          <IconGear size={16} />
          Settings
        </button>
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title="Conversation options">
        <div className="reader-options">
          <ReaderPreferences />
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              window.dispatchEvent(new Event("reader-shortcuts"));
            }}
          >
            Keyboard shortcuts
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              toggleSelectMode();
            }}
          >
            {selectMode ? "Exit selection" : "Select messages"}
          </button>
          <button type="button" onClick={() => setScreen("review")}>
            Review transcript
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              setInfoSheet(true);
            }}
          >
            Conversation information and diagnostics
          </button>
          <button type="button" onClick={() => setScreen("settings")}>
            Settings &amp; privacy
          </button>
        </div>
      </Sheet>
      {/* ------------------------------------------------------ message actions */}
      <Sheet
        open={actionsFor !== null}
        onClose={() => setActionsFor(null)}
        title="Message actions"
        description={
          actionsFor
            ? `${actionsFor.senderName ?? "System event"} · ${actionsFor.timestampIso ? actionsFor.timestampIso.slice(0, 16).replace("T", " ") : actionsFor.rawTimestamp}`
            : undefined
        }
      >
        {actionsFor ? (
          <div className="space-y-2">
            <p className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] px-3 py-2 text-[12px] text-[var(--text-2)]">
              {messageExcerpt(actionsFor, 200) || "(no text)"}
            </p>
            <OriginalLines doc={doc} message={actionsFor} />
            <div className="grid gap-2 sm:grid-cols-2">
              {(["pin", "favorite", "bookmark"] as const).map((kind) => {
                const on = hasMark(marks, doc.id, kind, actionsFor.id);
                const label = kind === "pin" ? "Pin" : kind === "favorite" ? "Favorite" : "Bookmark";
                return (
                  <button
                    key={kind}
                    type="button"
                    className="btn btn-outline"
                    aria-pressed={on}
                    onClick={() => toggleMarkOn(kind, actionsFor.id)}
                  >
                    {on ? `Remove ${label.toLowerCase()}` : label}
                  </button>
                );
              })}
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void copy(actionsFor.body, "Message text")}
              >
                Copy text
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() =>
                  void copy(
                    `[${actionsFor.rawTimestamp || actionsFor.timestampIso || "undated"}] ${actionsFor.senderName ?? "system"}: ${actionsFor.body}`,
                    "Message with sender and time",
                  )
                }
              >
                Copy with sender and time
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void copy(messageReference(doc.id, actionsFor.id), "Local reference")}
              >
                Copy local reference
              </button>
              <button
                type="button"
                className="btn btn-outline"
                aria-pressed={redactMessageIds.includes(actionsFor.id)}
                onClick={() => toggleRedactMessage(actionsFor.id)}
              >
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
              The local reference is generated by this app ({actionsFor.id}). It is not a WhatsApp message id and only
              identifies this record inside this imported archive. Marks live in memory
              {storageMode === "indexeddb"
                ? " and in this browser's storage (not encrypted)"
                : " and disappear when you close the tab"}
              .
            </p>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={markedSheet}
        onClose={() => setMarkedSheet(false)}
        title="Marked messages"
        description={marked.count.toLocaleString() + " distinct records in this conversation"}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Mark type">
            {(["pin", "favorite", "bookmark"] as const).map((kind) => {
              const count =
                kind === "pin"
                  ? docMarks.pins.length
                  : kind === "favorite"
                    ? docMarks.favorites.length
                    : docMarks.bookmarks.length;
              return (
                <button
                  key={kind}
                  type="button"
                  className="chip"
                  aria-pressed={markedTab === kind}
                  onClick={() => setMarkedTab(kind)}
                >
                  {kind === "pin" ? "Pinned" : kind === "favorite" ? "Favorites" : "Bookmarks"} ({count})
                </button>
              );
            })}
          </div>
          {!markedCount ? <p className="hint">Open a message’s actions to bookmark, pin or favorite it.</p> : null}
          <ul className="space-y-1.5">
            {(markedTab === "pin"
              ? docMarks.pins
              : markedTab === "favorite"
                ? docMarks.favorites
                : docMarks.bookmarks
            ).map((id) => {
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
                      {m.senderName ?? "System"} ·{" "}
                      {m.timestampIso ? m.timestampIso.slice(0, 16).replace("T", " ") : m.rawTimestamp}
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
      <Sheet
        open={daySheet}
        onClose={() => setDaySheet(false)}
        title="Jump to a record or date"
        description={
          messages.length.toLocaleString() +
          " imported records · " +
          index.days.size.toLocaleString() +
          " days with records"
        }
      >
        <button
          className="btn btn-outline mb-3"
          type="button"
          disabled={!messages.length}
          onClick={() => {
            setDaySheet(false);
            jumpTo(messages[0].id);
          }}
        >
          First message
        </button>
        <form
          className="mb-4 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const m = messages[Number(record) - 1];
            if (m) {
              setDaySheet(false);
              jumpTo(m.id);
            }
          }}
        >
          <label className="min-w-0 flex-1 text-[14px] font-semibold">
            Record number
            <input
              required
              type="number"
              inputMode="numeric"
              min={1}
              max={messages.length}
              className="input mt-1"
              value={record}
              placeholder={"1 – " + messages.length.toLocaleString()}
              onChange={(e) => setRecord(e.target.value)}
            />
          </label>
          <button className="btn btn-primary" type="submit">
            Go
          </button>
        </form>
        {doc.importSummary.unresolvedDates > 0 ? (
          <p className="hint mb-3">{doc.importSummary.unresolvedDates} unresolved dates are outside the calendar.</p>
        ) : null}
        <ActivityCalendar
          byDay={days}
          initialDay={currentDay}
          onDay={(day) => {
            const target = index.days.get(day);
            if (target) {
              setDaySheet(false);
              jumpTo(messages[target.firstSequence].id);
            }
          }}
        />
      </Sheet>

      {/* ------------------------------------------------------- participants */}
      <Sheet
        open={peopleSheet}
        onClose={() => {
          setPeopleSheet(false);
          setPersonQuery("");
        }}
        title="Participants"
        description="Search by name or number. Labels stay in this tab."
      >
        {doc.participants.length > 0 && (
          <div className="people-filter">
            <div className="desk-query">
              <IconSearch size={16} />
              <input
                type="search"
                aria-label="Search participants"
                placeholder="Name or phone number"
                autoComplete="off"
                spellCheck={false}
                dir="auto"
                ref={peopleInput}
                data-initial-focus=""
                value={personQuery}
                onChange={(event) => filterPeople(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && personQuery) {
                    event.stopPropagation();
                    event.preventDefault();
                    filterPeople("");
                  }
                }}
              />
              {personQuery && (
                <button
                  type="button"
                  aria-label="Clear participant search"
                  onClick={() => {
                    filterPeople("");
                    peopleInput.current?.focus();
                  }}
                >
                  <IconClose size={16} />
                </button>
              )}
            </div>
            <p role="status" aria-live="polite">
              {personQuery.trim() ? matches.length + " of " : ""}
              {doc.participants.length} participants
            </p>
          </div>
        )}
        <ul className="space-y-2" data-people="">
          {doc.participants.length > 0 && matches.length === 0 && (
            <li className="people-empty">
              <strong>No matching participants</strong>
              <p>Try part of a name or the last few digits.</p>
            </li>
          )}
          {matches.map((participant) => (
            <li
              key={participant.id}
              className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--line)] px-3 py-2.5"
            >
              <span
                className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-[14px] font-semibold text-white"
                style={{ background: accentFor(participant.id, doc.participants) }}
                aria-hidden="true"
              >
                {/[0-9]/.test(participant.displayName[0] || "") || participant.displayName.startsWith("+") ? (
                  <IconUser size={16} />
                ) : (
                  Array.from(participant.displayName).slice(0, 2).join("").toUpperCase()
                )}
              </span>
              <span className="min-w-0 flex-1">
                <bdi className="block text-[14px] font-semibold [overflow-wrap:anywhere]">
                  {participant.displayName}
                </bdi>
                <span className="block text-[12px] tabular-nums text-[var(--text-3)]">
                  {participant.messageCount.toLocaleString()} {participant.messageCount === 1 ? "message" : "messages"}{" "}
                  · first seen at record #{(participant.firstSeenSequence ?? 0) + 1}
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
              <label className="basis-full text-[12px] text-[var(--text-2)]">
                Local label
                <input
                  value={labels[participant.id] ?? ""}
                  aria-label={"Local label for " + participant.displayName}
                  className="input mt-1"
                  maxLength={64}
                  dir="auto"
                  placeholder="Optional"
                  onChange={(e) => setLocalLabel(participant.id, e.target.value)}
                />
              </label>
            </li>
          ))}
          {doc.participants.length === 0 ? (
            <li className="text-[14px] text-[var(--text-3)]">
              No sender names were present in this export. All records are shown on the left with no attribution,
              because none exists in the source.
            </li>
          ) : null}
        </ul>
        <Divider />
        <KeyValue
          items={[
            [
              "Conversation type",
              doc.kind === "group" ? "Group" : doc.kind === "direct" ? "One-to-one" : "Not determinable",
            ],
            [
              "Kind evidence",
              doc.kind === "group" ? "Group events or more than two senders" : "Two or fewer senders, no group events",
            ],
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
            <Tile
              label="Omitted by export"
              value={doc.importSummary.attachmentsOmitted.toLocaleString()}
              tone="muted"
            />
            <Tile
              label="Media missing"
              value={doc.importSummary.attachmentsMissing.toLocaleString()}
              tone={doc.importSummary.attachmentsMissing ? "warn" : "muted"}
            />
            <Tile
              label="Ambiguous"
              value={doc.importSummary.attachmentsAmbiguous.toLocaleString()}
              tone={doc.importSummary.attachmentsAmbiguous ? "warn" : "muted"}
            />
            <Tile
              label="Unsupported"
              value={doc.importSummary.attachmentsUnsupported.toLocaleString()}
              tone={doc.importSummary.attachmentsUnsupported ? "warn" : "muted"}
            />
            <Tile
              label="Unparsed lines"
              value={doc.importSummary.skippedLines.toLocaleString()}
              tone={doc.importSummary.skippedLines ? "danger" : "muted"}
            />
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
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setInfoSheet(false);
                setScreen("review");
              }}
            >
              <IconCalendar size={16} /> Review detection & inventory
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setInfoSheet(false);
                setDaySheet(true);
              }}
            >
              <IconCalendar size={16} /> Jump to date
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setInfoSheet(false);
                setScreen("settings");
              }}
            >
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
    tone === "ok"
      ? "text-[var(--ok)]"
      : tone === "warn"
        ? "text-[var(--warn)]"
        : tone === "danger"
          ? "text-[var(--danger)]"
          : tone === "muted"
            ? "text-[var(--text-3)]"
            : "text-[var(--text)]";
  return (
    <div className="panel px-3 py-2">
      <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-3)]">{label}</div>
      <div
        className={cn("mt-0.5 text-[16px] font-semibold tabular-nums leading-tight", toneClass)}
        style={{ fontFamily: "var(--font-display)" }}
      >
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
