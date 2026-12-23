import type { RecordRef } from "@/core/workspace";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useActiveIndex, useApp } from "@/store";
import {
  attachmentSearchName,
  makeSnippet,
  parseQuery,
  countMatches,
  describeHit,
  participantKey,
  findOriginalRanges,
  PAGE_SIZE,
  type SearchFilters,
} from "@/core/search";
import type { MessageType } from "@/core/types";
import { CategoryGlyph, accentFor } from "@/components/messages";
import { IconAlert, IconChevronLeft, IconArrowLeft, IconClose, IconFilter, IconSearch } from "@/components/icons";
import { Spinner, Callout, Highlight, Sheet, Switch } from "@/components/ui";

const TYPE_OPTIONS: { value: MessageType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "image", label: "Images" },
  { value: "video", label: "Video" },
  { value: "gif", label: "GIF" },
  { value: "audio", label: "Audio" },
  { value: "sticker", label: "Stickers" },
  { value: "document", label: "Documents" },
  { value: "contact", label: "Contacts" },
  { value: "location", label: "Locations" },
  { value: "system", label: "System" },
  { value: "unknown", label: "Unknown" },
];

export default function SearchScreen() {
  const doc = useActiveDoc();
  const darkSurface = useApp((s) => s.theme === "dark");
  const index = useActiveIndex();
  const filters = useApp((s) => s.filters);
  const conversations = useApp((s) => s.conversations);
  const indexes = useApp((s) => s.indexes);
  const searchScope = useApp((s) => s.searchScope);
  const setSearchScope = useApp((s) => s.setSearchScope);
  const view = useApp((s) => s.searchView);
  const update = useApp((s) => s.updateSearch);
  const choose = useApp((s) => s.selectMatches);
  const choices = useApp((s) => s.choices);
  const open = useApp((s) => s.openMatch);
  const back = useApp((s) => s.leaveSearch);
  const scroller = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ count: number; scanned: number; hits: readonly RecordRef[] } | null>(null);
  const [stopped, setStopped] = useState(false);
  const [attempt, retry] = useState(0);
  const rememberSearches = useApp((s) => s.rememberSearches);
  const searchHistory = useApp((s) => s.searchHistory);
  const setRememberSearches = useApp((s) => s.setRememberSearches);
  const recordSearch = useApp((s) => s.recordSearch);
  const clearSearchHistory = useApp((s) => s.clearSearchHistory);
  const setFilters = useApp((s) => s.setFilters);
  const setScreen = useApp((s) => s.setScreen);

  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const results = view.result;
  const docs = useMemo(() => (searchScope === "all" ? conversations : doc ? [doc] : []), [doc, conversations, searchScope]);
  const byId = useMemo(() => new Map(docs.map((chat) => [chat.id, chat])), [docs]);
  const terms = useMemo(() => parseQuery(filters.query), [filters.query]);
  const senders = useMemo(
    () =>
      docs.flatMap((chat, i) =>
        chat.participants.map((p) => ({
          id: participantKey(chat.id, p.id),
          displayName: searchScope === "active" ? p.displayName : p.displayName + " · " + (i + 1) + ". " + chat.title,
        })),
      ),
    [docs, searchScope],
  );
  const unresolved = docs.reduce((n, d) => n + d.importSummary.unresolvedDates, 0);
  const active = !!(
    terms.length ||
    filters.filename?.trim() ||
    filters.types.length ||
    filters.participantIds.length ||
    filters.dateFrom !== undefined ||
    filters.dateTo !== undefined ||
    filters.mediaState !== "any" ||
    !filters.includeSystemEvents
  );
  const inSearch = useApp((s) => s.screen === "search");
  useLayoutEffect(()=>{
    if (!inSearch) return;
    const pane=scroller.current;
    return ()=>{
      const latest=useApp.getState();
      if(pane && !latest.searchView.inContext && latest.searchView.result===results && results)latest.updateSearch({scrollTop:pane.scrollTop});
    };
  },[results, inSearch]);
  const first = view.page * PAGE_SIZE;
  const hits = useMemo(() => results?.hits.slice(first, first + PAGE_SIZE) ?? progress?.hits ?? [], [results, first, progress]);
  // Highlight each visible hit once, even while the count keeps increasing.
  const descriptions = useMemo(() => hits.map((ref) => {
    const hitDoc = byId.get(ref.conversationId);
    const message = hitDoc?.messages[ref.sequence];
    if (!hitDoc || !message) return null;
    const hit = describeHit(message, filters);
    return {hitDoc, message, hit, snippet: makeSnippet(message.body, hit.ranges)};
  }), [hits, byId, filters]);
  const pages = Math.ceil((results?.hits.length ?? 0) / PAGE_SIZE);
  const selected = docs.reduce((n, d) => n + (choices[d.id]?.selectedIds.length ?? 0), 0);
  const selectedChats = docs.filter((d) => choices[d.id]?.selectedIds.length);
  const go = (page: number) => update({ page, cursor: -1, scrollTop: 0 });
  const stop = () => {
    controller.current?.abort();
    setStopped(true);
    setProgress(null);
  };

  useLayoutEffect(() => {
    if (!results || !scroller.current) return;
    const root = scroller.current;
    const row = root.querySelector<HTMLElement>('[aria-current="true"]');
    root.scrollTop = Math.max(0, view.scrollTop);
    if (row) {
      row.focus({ preventScroll: true });
      const rect = row.getBoundingClientRect(),
        bounds = root.getBoundingClientRect();
      if (view.scrollTop < 0 || rect.bottom <= bounds.top || rect.top >= bounds.bottom) row.scrollIntoView({ block: "center" });
    }
  }, [results, view.page, view.cursor, view.scrollTop]);

  useEffect(() => {
    if (view.cursor < 0) inputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (results) return;
    setProgress(null);
    setStopped(false);
    if (!active) return;
    const task = new AbortController();
    controller.current = task;
    const timer = window.setTimeout(() => {
      // The scan still yields to cancellation every slice. Updating a whole
      // result list for every slice can keep slower devices busy painting.
      let lastPaint = -Infinity;
      let visible: readonly RecordRef[] = [];
      void countMatches(docs, indexes, filters, task.signal, (count, scanned, hits) => {
        const now = performance.now();
        if (now - lastPaint < 160 && count !== PAGE_SIZE) return;
        lastPaint = now;
        if (visible.length < PAGE_SIZE) visible = hits;
        setProgress({ count, scanned, hits: visible });
      }).then((result) => {
        const latest = useApp.getState();
        if (
          result &&
          !task.signal.aborted &&
          latest.filters === filters &&
          latest.indexes === indexes &&
          latest.screen === "search"
        ) {
          update({ result });
          setProgress(null);
        }
      });
    }, 90);
    return () => {
      task.abort();
      window.clearTimeout(timer);
    };
  }, [active, attempt, docs, filters, indexes, results, update]);

  // History is recorded only when the user switched it on, and only for settled queries.
  useEffect(() => {
    if (!rememberSearches || filters.query.trim().length < 2) return;
    const timer = window.setTimeout(() => recordSearch(filters.query), 900);
    return () => window.clearTimeout(timer);
  }, [filters.query, rememberSearches, recordSearch]);

  if (!doc || !index) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconSearch size={24} />
        <h1 className="mt-3 text-[20px]">Nothing to search yet</h1>
        <p className="mt-2 text-[14px] text-[var(--text-3)]">
          Import an export first; the index is built from the reconstructed records only.
        </p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
          Go to import
        </button>
      </div>
    );
  }

  const activeFilterCount =
    (filters.filename?.trim() ? 1 : 0) +
    filters.participantIds.length +
    filters.types.length +
    (filters.dateFrom !== undefined ? 1 : 0) +
    (filters.dateTo !== undefined ? 1 : 0) +
    (filters.mediaState !== "any" ? 1 : 0) +
    (filters.includeSystemEvents ? 0 : 1) +
    (filters.searchFilenames ? 0 : 1);

  return (
    <div className="reader-secondary flex h-full min-h-0 flex-col">
      <header className="z-20 flex-none border-b border-[var(--line)] bg-[var(--surface)] safe-top">
        <div className="mx-auto max-w-[1120px] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <button type="button" className="icon-btn" onClick={back} aria-label="Back to conversation">
              <IconArrowLeft className="back-arrow" size={20} /><IconChevronLeft className="back-chevron" size={20} />
            </button>
            <div className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]">
                <IconSearch size={16} />
              </span>
              <input
                ref={inputRef}
                type="search"
                inputMode="search"
                className="input chat-search"
                style={{ paddingInline: "2.25rem" }}
                placeholder="Search messages, senders and filenames"
                value={filters.query}
                onChange={(event) => setFilters({ query: event.target.value })}
                aria-label="Search query"
              />
              {filters.query ? (
                <button
                  type="button"
                  className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-[var(--text-3)] hover:text-[var(--text)]"
                  onClick={() => {
                    setFilters({ query: "" });
                  }}
                  aria-label="Clear search"
                >
                  <IconClose size={16} />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              className="icon-btn relative"
              onClick={() => setSheetOpen(true)}
              aria-label={`Search filters, ${activeFilterCount} active`}
            >
              <IconFilter />
              {activeFilterCount > 0 ? (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--action)] px-1 text-[12px] font-semibold leading-none text-[var(--on-action)]">
                  {activeFilterCount}
                </span>
              ) : null}
            </button>
          </div>
          <p className="mt-1.5 pl-11 text-[12px] text-[var(--text-3)]">Use quotes for a phrase. Nothing is sent anywhere.</p>
          {conversations.length > 1 ? (
            <div className="mt-2 flex flex-wrap gap-2 sm:pl-11" role="group" aria-label="Search scope">
              <button
                type="button"
                className="chip"
                aria-pressed={searchScope === "active"}
                onClick={() => setSearchScope("active")}
              >
                This conversation
              </button>
              <button type="button" className="chip" aria-pressed={searchScope === "all"} onClick={() => setSearchScope("all")}>
                All {conversations.length} conversations
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div ref={scroller} data-results="" className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1120px] px-3 py-4">
          {!active ? (
            <div className="space-y-4">
              <Callout
                tone="brand"
                icon={<IconSearch size={20} />}
                title={`${docs.reduce((n, d) => n + d.messages.length, 0).toLocaleString()} records indexed in ${docs.reduce((n, d) => n + indexes[d.id].builtInMs, 0).toLocaleString()} ms`}
              >
                Type a term to search message text, sender names and attachment filenames, or open filters to browse by
                participant, date or media type.
              </Callout>
              {rememberSearches && searchHistory.length > 0 ? (
                <div>
                  <span className="label">Recent searches (stored locally)</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {searchHistory.map((h) => (
                      <button
                        key={h}
                        type="button"
                        className="chip"
                        onClick={() => {
                          setFilters({ query: h });
                        }}
                      >
                        {h.length > 28 ? `${h.slice(0, 27)}…` : h}
                      </button>
                    ))}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearSearchHistory}>
                      Clear history
                    </button>
                  </div>
                </div>
              ) : null}
              <div>
                <span className="label">Quick filters</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="chip" onClick={() => setFilters({ types: ["image", "video", "gif"] })}>
                    Messages with photos or video
                  </button>
                  <button type="button" className="chip" onClick={() => setFilters({ mediaState: "missing-media" })}>
                    Missing media
                  </button>
                  <button type="button" className="chip" onClick={() => setFilters({ types: ["system"] })}>
                    System and group events
                  </button>
                  {senders.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="chip max-w-full"
                      onClick={() => setFilters({ participantIds: [p.id] })}
                    >
                      <span className="truncate">{p.displayName}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {!results ? (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[14px]">
                  {stopped ? (
                    <>
                      <span role="status">Counting cancelled</span>
                      <button className="btn btn-sm btn-outline" onClick={() => retry(attempt + 1)}>
                        Restart search
                      </button>
                    </>
                  ) : (
                    <>
                      <span role="status">
                        <Spinner size={16} /> Counting… {(progress?.count ?? 0).toLocaleString()} found · {(progress?.scanned ?? 0).toLocaleString()}{" "}
                        scanned
                      </span>
                      <button className="btn btn-sm btn-outline" type="button" onClick={stop}>
                        Cancel search
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
                    <strong role="status" className="text-[16px] tabular-nums">
                      {results.hits.length.toLocaleString()} {results.hits.length === 1 ? "result" : "results"}
                    </strong>
                    <span className="hint">
                      {results.scanned.toLocaleString()} records · {results.durationMs} ms
                    </span>
                  </div>
                  {pages > 1 ? (
                    <nav
                      aria-label="Results pages"
                      className="page-controls mb-2 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1"
                    >
                      <button
                        className="icon-btn disabled:opacity-30"
                        aria-label="First page"
                        disabled={!view.page}
                        onClick={() => go(0)}
                      >
                        «
                      </button>
                      <button className="btn btn-ghost btn-sm" disabled={!view.page} onClick={() => go(view.page - 1)}>
                        Previous
                      </button>
                      <span className="text-[12px] font-semibold tabular-nums" aria-live="polite">
                        {view.page + 1} / {pages}
                      </span>
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={view.page + 1 === pages}
                        onClick={() => go(view.page + 1)}
                      >
                        Next
                      </button>
                      <button
                        className="icon-btn disabled:opacity-30"
                        aria-label="Last page"
                        disabled={view.page + 1 === pages}
                        onClick={() => go(pages - 1)}
                      >
                        »
                      </button>
                    </nav>
                  ) : null}
                  {results.hits.length > 0 ? (
                    <div className="mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="btn btn-sm btn-outline" onClick={() => choose(hits)}>
                          Select page ({hits.length})
                        </button>
                        <button type="button" className="btn btn-sm btn-outline" onClick={() => choose(results.hits)}>
                          Select all ({results.hits.length.toLocaleString()})
                        </button>
                        {searchScope === "active" ? (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              choose(results.hits);
                              setScreen("export");
                            }}
                          >
                            Export all matches
                          </button>
                        ) : null}
                      </div>
                      <p className="hint mt-2">
                        Selection replaces earlier choices in {searchScope === "active" ? "this chat" : "all open chats"}.
                      </p>
                      {selected > 0 ? (
                        <div className="mt-2 rounded-xl bg-[var(--brand-soft)] p-2 text-[12px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong role="status">
                              {selected.toLocaleString()} selected in {selectedChats.length}{" "}
                              {selectedChats.length === 1 ? "chat" : "chats"}
                            </strong>
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => choose([])}>
                              Clear selection
                            </button>
                          </div>
                          {selectedChats.map((chat) => (
                            <button
                              className="btn btn-sm btn-ghost max-w-full"
                              type="button"
                              key={chat.id}
                              onClick={() => {
                                if (chat.id !== doc.id) useApp.getState().setActiveConversation(chat.id, true);
                                setScreen("export");
                              }}
                            >
                              <span className="truncate">
                                Export selected · {chat.title} ({choices[chat.id].selectedIds.length.toLocaleString()})
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
              {results && results.hits.length === 0 ? (
                <div className="space-y-3">
                  <Callout tone="warn" icon={<IconAlert size={20} />} title="No record matched">
                    Nothing in this export matched the current query and filters. Attachment content is not searched: only
                    filenames and message text exist in the export.
                  </Callout>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setSheetOpen(true)}>
                    <IconFilter size={16} /> Review filters
                  </button>
                </div>
              ) : (
                <ul className="space-y-2">
                  {hits.map((ref, i) => {
                    const item = descriptions[i];
                    if (!item) return null;
                    const {hitDoc, message, hit, snippet} = item;
                    const cursor = first + i;
                    return (
                      <li key={ref.conversationId + ":" + ref.messageId}>
                        <button
                          type="button"
                          data-hit={cursor + 1}
                          aria-current={view.cursor === cursor ? "true" : undefined}
                          disabled={!results}
                          className="card w-full p-3 text-left hover:border-[var(--brand)] aria-current:ring-2 aria-current:ring-[var(--brand)] sm:p-4"
                          onClick={() => open(cursor, scroller.current?.scrollTop)}
                        >
                          {searchScope === "all" ? (
                            <div className="mb-0.5 truncate text-[12px] font-semibold text-[var(--brand-ink)]">
                              {hitDoc.title}
                            </div>
                          ) : null}
                          <div className="flex items-baseline justify-between gap-3">
                            <span
                              className="truncate text-[14px] font-semibold"
                              style={{ color: accentFor(message.senderId, hitDoc.participants, darkSurface) }}
                            >
                              {message.senderName ? (
                                <bdi>
                                  <Highlight
                                    text={message.senderName}
                                    ranges={terms.flatMap((t) => findOriginalRanges(message.senderName!, t))}
                                  />
                                </bdi>
                              ) : message.isSystemEvent ? (
                                "System event"
                              ) : (
                                "No sender in source"
                              )}
                            </span>
                            <span className="flex-none text-[12px] tabular-nums text-[var(--text-3)]">
                              {message.timestampIso
                                ? message.timestampIso.slice(0, 16).replace("T", " ")
                                : message.rawTimestamp}
                            </span>
                          </div>
                          <p dir="auto" className="mt-1 wrap-anywhere text-start text-[14px] leading-snug text-[var(--text-2)]">
                            {snippet.leadingEllipsis ? "…" : ""}
                            <Highlight text={snippet.text} ranges={snippet.ranges} />
                            {snippet.trailingEllipsis ? "…" : ""}
                          </p>
                          {message.attachments.length > 0 ? (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {message.attachments.map((attachment, attachmentIndex) => (
                                <span
                                  key={attachment.id}
                                  className={cn(
                                    "inline-flex max-w-full wrap-anywhere items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px]",
                                    attachment.status === "matched"
                                      ? "border-[var(--line)] bg-[var(--surface-2)] text-[var(--text-2)]"
                                      : attachment.status === "missing"
                                        ? "border-dashed border-[var(--warn)] text-[var(--warn)]"
                                        : "border-[var(--line)] text-[var(--text-3)]",
                                  )}
                                >
                                  <CategoryGlyph category={attachment.category} size={12} />
                                  <Highlight
                                    text={attachmentSearchName(attachment) || attachment.status}
                                    ranges={hit.filenameRanges[attachmentIndex] ?? []}
                                  />
                                </span>
                              ))}
                            </div>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-[12px] text-[var(--text-3)]">
                            <span className="font-semibold text-[var(--brand-ink)]">Show surrounding messages</span>
                            <span className="block sm:ml-2 sm:inline">
                              Record #{(message.sequence + 1).toLocaleString()} · line{" "}
                              {message.sourceLineStart.toLocaleString()}
                            </span>
                            {message.diagnostics.length > 0 ? ` · ${message.diagnostics.length} note(s)` : ""}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Search filters"
        description="Filters apply to the reconstructed records only"
        footer={
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary flex-1" onClick={() => setSheetOpen(false)}>
              Show results
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setFilters({
                  query: "",
                  filename: "",
                  participantIds: [],
                  dateFrom: undefined,
                  dateTo: undefined,
                  types: [],
                  mediaState: "any",
                  includeSystemEvents: true,
                  searchFilenames: true,
                } satisfies SearchFilters);
              }}
            >
              Reset
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div>
            <span className="label">Participant</span>
            <div className="flex flex-wrap gap-2">
              {senders.map((p) => {
                const on = filters.participantIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="chip max-w-full"
                    style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}
                    aria-pressed={on}
                    onClick={() =>
                      setFilters({
                        participantIds: on
                          ? filters.participantIds.filter((id) => id !== p.id)
                          : [...filters.participantIds, p.id],
                      })
                    }
                  >
                    {p.displayName}
                  </button>
                );
              })}
              {senders.length === 0 ? (
                <span className="text-[12px] text-[var(--text-3)]">No senders in this export</span>
              ) : null}
            </div>
          </div>

          <div>
            <span className="label">Date range</span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="hint mb-1 block" htmlFor="date-from">
                  From
                </label>
                <input
                  id="date-from"
                  type="date"
                  className="input"
                  value={filters.dateFrom !== undefined ? new Date(filters.dateFrom).toISOString().slice(0, 10) : ""}
                  onChange={(event) =>
                    setFilters({ dateFrom: event.target.value ? Date.parse(`${event.target.value}T00:00:00Z`) : undefined })
                  }
                />
              </div>
              <div>
                <label className="hint mb-1 block" htmlFor="date-to">
                  To
                </label>
                <input
                  id="date-to"
                  type="date"
                  className="input"
                  value={filters.dateTo !== undefined ? new Date(filters.dateTo).toISOString().slice(0, 10) : ""}
                  onChange={(event) =>
                    setFilters({ dateTo: event.target.value ? Date.parse(`${event.target.value}T23:59:59Z`) : undefined })
                  }
                />
              </div>
            </div>
            {unresolved > 0 ? (
              <p className="mt-2 text-[12px] text-[var(--warn)]">
                {unresolved} unresolved timestamp(s) are excluded when filtering by date. Clear date filters to search all
                records.
              </p>
            ) : null}
          </div>

          <div>
            <span className="label">Message type</span>
            <div className="flex flex-wrap gap-2">
              {TYPE_OPTIONS.map((option) => {
                const on = filters.types.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    className="chip max-w-full"
                    style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}
                    aria-pressed={on}
                    onClick={() =>
                      setFilters({
                        types: on ? filters.types.filter((t) => t !== option.value) : [...filters.types, option.value],
                      })
                    }
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="label">Attachment filename</span>
            <input
              className="input"
              placeholder="All filenames"
              type="text"
              value={filters.filename ?? ""}
              onChange={(e) => setFilters({ filename: e.target.value })}
            />
          </label>
          <div>
            <span className="label">Media state</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  "any",
                  "with-media",
                  "without-media",
                  "missing-media",
                  "omitted-media",
                  "ambiguous-media",
                  "unsupported-media",
                ] as const
              ).map((state) => (
                <button
                  key={state}
                  type="button"
                  className="chip"
                  aria-pressed={filters.mediaState === state}
                  onClick={() => setFilters({ mediaState: state })}
                >
                  {state === "any"
                    ? "Any"
                    : state === "with-media"
                      ? "Has linked media"
                      : state === "without-media"
                        ? "No media"
                        : state === "missing-media"
                          ? "Media missing"
                          : state === "omitted-media"
                            ? "Media omitted"
                            : state === "ambiguous-media"
                              ? "Media ambiguous"
                              : "Media unsupported"}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            <Switch
              checked={filters.includeSystemEvents}
              onChange={(next) => setFilters({ includeSystemEvents: next })}
              label="Include system and group events"
              description="Encryption notices, membership changes and deleted-message markers"
            />
            <Switch
              checked={rememberSearches}
              onChange={setRememberSearches}
              label="Remember my searches"
              description="Off by default. History covers all open chats. Saving a source also keeps this history in unencrypted browser storage."
            />
            <Switch
              checked={filters.searchFilenames}
              onChange={(next) => setFilters({ searchFilenames: next })}
              label="Also search attachment filenames"
              description="Matches names like IMG-20240512-WA0001.jpg"
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
}
