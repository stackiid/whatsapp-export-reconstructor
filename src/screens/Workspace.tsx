import { Presence } from "@/components/motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useApp, type Screen } from "@/store";
import { buildLibraryRows, filterRows, sortRows, EMPTY_LIBRARY_FILTER } from "@/core/workspace";
import {
  IconBookmark,
  IconChats,
  IconClose,
  IconDoc,
  IconEye,
  IconEyeSlash,
  IconFolder,
  IconGear,
  IconKeyboard,
  IconMedia,
  IconMoon,
  IconSearch,
  IconSun,
  IconUpload,
  IconUsers,
} from "@/components/icons";
import { Sheet } from "@/components/ui";
import { ChatFilters } from "@/components/ChatFilters";
import Conversation from "./Conversation";

const split = "(min-width: 860px)";
const dock = "(min-width: 1240px)";
function subscribe(listener: () => void) {
  const queries = [window.matchMedia(split), window.matchMedia(dock)];
  queries.forEach((q) => q.addEventListener("change", listener));
  return () => queries.forEach((q) => q.removeEventListener("change", listener));
}
function widthMode() {
  return window.matchMedia(dock).matches ? "wide" : window.matchMedia(split).matches ? "split" : "single";
}
const tabs = [
  ["library", "Conversation library", IconFolder],
  ["conversation", "Chat", IconChats],
  ["search", "Search", IconSearch],
  ["gallery", "Media", IconMedia],
  ["export", "Export", IconDoc],
] as const;
const keyHelp = [
  ["Ctrl / ⌘ + K", "Find a chat"],
  ["Ctrl / ⌘ + Shift + F", "Search messages"],
  ["Alt + ↑ / ↓", "Previous or next filtered chat"],
  ["F3 / Shift + F3", "Next or previous match"],
  ["Esc", "Close the open view"],
  ["?", "Keyboard shortcuts"],
];
function keyboardFocus(selector: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));
}
function openChat(id: string) {
  const state = useApp.getState();
  if (id !== state.activeConversationId) state.setActiveConversation(id);
  else if (state.searchView.inContext) {
    state.updateSearch({ inContext: false, origin: null, preview: undefined });
    state.setReaderHighlight([]);
  }
  state.setScreen("conversation");
}

function visibleChats({
  conversations,
  archives,
  marks,
  libraryFilter,
  librarySort,
}: Pick<ReturnType<typeof useApp.getState>, "conversations" | "archives" | "marks" | "libraryFilter" | "librarySort">) {
  const sources = archives.map((a) => ({
    id: a.id,
    fileName: a.fileName,
    importedAt: a.importedAt,
    conversationIds: a.conversationIds,
    health: a.report?.status ?? ("unknown" as const),
  }));
  return sortRows(filterRows(buildLibraryRows(conversations, sources, marks), libraryFilter), librarySort);
}

function ChatList({ shortcuts }: { shortcuts: () => void }) {
  const docs = useApp((s) => s.conversations);
  const archives = useApp((s) => s.archives);
  const marks = useApp((s) => s.marks);
  const index = useApp((s) => s.indexes);
  const anchors = useApp((s) => s.anchors);
  const current = useApp((s) => s.activeConversationId);
  const filter = useApp((s) => s.libraryFilter);
  const sort = useApp((s) => s.librarySort);
  const previews = useApp((s) => s.showPreviews);
  const browse = useApp((s) => s.setLibraryFilter);
  const list = useRef<HTMLDivElement>(null);
  const data = useMemo(() => new Map(docs.map((doc) => [doc.id, doc])), [docs]);
  const rows = useMemo(
    () => visibleChats({ conversations: docs, archives, marks, libraryFilter: filter, librarySort: sort }),
    [docs, archives, marks, filter, sort],
  );
  useLayoutEffect(() => {
    const pane = list.current;
    if (!pane) return;
    const position = useApp.getState().listScroll;
    if (position !== null) pane.scrollTop = position;
    else {
      pane.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
      useApp.setState({ listScroll: pane.scrollTop });
    }
  }, [filter, sort]);
  return (
    <section className="desk-list" aria-label="Chat list">
      <div className="desk-list-head">
        <h1>Chats</h1>
        <button type="button" onClick={shortcuts} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <IconKeyboard size={20} />
        </button>
        <button
          type="button"
          aria-label={previews ? "Hide previews" : "Show previews"}
          title={previews ? "Hide previews" : "Show previews"}
          aria-pressed={previews}
          onClick={() => useApp.setState({ showPreviews: !previews })}
        >
          {previews ? <IconEyeSlash size={20} /> : <IconEye size={20} />}
        </button>
      </div>
      <div className="desk-query">
        <IconSearch size={16} />
        <input
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-label="Find a chat"
          aria-keyshortcuts="Control+k Meta+k"
          placeholder="Search chats or files"
          value={filter.text}
          onChange={(event) => browse({ text: event.target.value })}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "Enter") {
              event.preventDefault();
              const row = list.current?.querySelector("button");
              if (event.key === "Enter") row?.click();
              row?.focus();
            }
          }}
        />
        {filter.text ? (
          <button
            type="button"
            aria-label="Clear chat search"
            onClick={() => {
              browse({ text: "" });
              keyboardFocus(".desk-query input");
            }}
          >
            <IconClose size={16} />
          </button>
        ) : null}
      </div>
      <ChatFilters />
      {filter.health !== "all" || filter.platform !== "all" ? (
        <button type="button" className="more-filters" onClick={() => browse({ health: "all", platform: "all" })}>
          Clear archive filters
        </button>
      ) : null}
      <div
        ref={list}
        className="desk-rows thin-scroll"
        onScroll={(e) => useApp.setState({ listScroll: e.currentTarget.scrollTop })}
        onKeyDown={(event) => {
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || event.altKey) return;
          const buttons = [...event.currentTarget.querySelectorAll("button")];
          const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
          event.preventDefault();
          buttons[
            event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : i + (event.key === "ArrowUp" ? -1 : 1)
          ]?.focus();
        }}
      >
        {rows.map((row) => {
          const id = row.conversationId,
            doc = data.get(id)!;
          const last = doc.messages[doc.messages.length - 1];
          const date = last?.timestampIso?.slice(0, 10);
          const point = anchors[id]?.messageId ?? marks[id]?.readingPosition;
          const seq = point ? index[id]?.byId.get(point)?.sequence : undefined;
          const avatar = doc.title
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((word) => Array.from(word)[0])
            .join("")
            .toUpperCase();
          const tint = Array.from(doc.title).reduce((n, c) => n + c.charCodeAt(0), 0) % 6;
          return (
            <button
              key={id}
              type="button"
              className="desk-chat"
              aria-current={current === id ? "true" : undefined}
              onClick={() => openChat(id)}
            >
              <span aria-hidden="true" className="desk-avatar" data-tint={tint}>
                {row.kind === "group" ? <IconUsers size={20} /> : avatar || "?"}
              </span>
              <span className="desk-row-text">
                <span className="desk-heading">
                  <bdi title={doc.title}>{doc.title}</bdi>
                  {date ? (
                    <time dateTime={date}>
                      {date.slice(8)}{" "}
                      {
                        ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
                          Number(date.slice(5, 7)) - 1
                        ]
                      }
                    </time>
                  ) : null}
                </span>
                {previews && last ? (
                  <bdi data-testid="chat-preview" className="desk-excerpt">
                    {last.body.slice(0, 140) || last.attachments[0]?.filename || "Attachment"}
                  </bdi>
                ) : null}
                <span className="desk-source">
                  <bdi title={row.archiveName}>{row.archiveName}</bdi>
                  {row.marked ? (
                    <span role="img" aria-label="Marked chat">
                      <IconBookmark size={12} />
                    </span>
                  ) : null}
                </span>
                <span className="desk-stats">
                  {row.messageCount.toLocaleString()} records
                  {row.mediaCount > 0 ? " · " + row.mediaCount.toLocaleString() + " media" : ""}
                  {seq !== undefined ? <span>Resume · {(seq + 1).toLocaleString()}</span> : null}
                </span>
              </span>
            </button>
          );
        })}
        {!rows.length ? (
          <div className="empty-filter">
            <p>No matching chats</p>
            <button type="button" className="btn btn-outline" onClick={() => browse(EMPTY_LIBRARY_FILTER)}>
              Clear filters
            </button>
          </div>
        ) : null}
      </div>
      <footer>
        <span role="status">
          {rows.length} of {docs.length} chats
        </span>
        <button type="button" onClick={() => useApp.getState().setScreen("library")}>
          Manage files
        </button>
      </footer>
    </section>
  );
}

function Rail({ screen }: { screen: Screen }) {
  const theme = useApp((s) => s.theme);
  const setScreen = useApp((s) => s.setScreen);
  return (
    <nav aria-label="Primary" className="desk-rail thin-scroll">
      {tabs.map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          data-open-tool={"rail-" + id}
          aria-label={label}
          title={label}
          aria-current={screen === id ? "page" : undefined}
          onClick={() => {
            if (id === "conversation" && screen === "search") useApp.getState().leaveSearch();
            else setScreen(id);
          }}
        >
          <Icon size={20} />
        </button>
      ))}
      <div className="desk-rule" />
      <button type="button" aria-label="Import another" title="Import another" onClick={() => setScreen("landing")}>
        <IconUpload size={20} />
      </button>
      <span className="flex-1" />
      <button
        type="button"
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        className="theme-toggle"
        title="Switch theme"
        onClick={() => useApp.getState().setTheme(theme === "dark" ? "light" : "dark")}
      >
        {theme === "dark" ? <IconSun size={20} /> : <IconMoon size={20} />}
      </button>
      <button type="button" aria-label="Settings" title="Settings" onClick={() => setScreen("settings")}>
        <IconGear size={20} />
      </button>
    </nav>
  );
}

export default function Workspace({ screen, panel }: { screen: Screen; panel: ReactNode }) {
  const mode = useSyncExternalStore(subscribe, widthMode, () => "single");
  const [help, setHelp] = useState(false);
  const active = useApp((s) => s.activeConversationId);
  const isPanel = screen !== "conversation";
  const back = () => {
    const s = useApp.getState();
    if (s.screen === "search") s.leaveSearch();
    else s.setScreen("conversation");
  };
  // Leaving Chat unmounts the trigger. Restore focus by its stable tool key.
  const lastTrigger = useRef<string | undefined>(undefined);
  const previousPanel = useRef<Screen | null>(null);
  const side = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (isPanel) {
      if (screen !== "search" && previousPanel.current !== screen)
        side.current?.querySelector("button")?.focus({ preventScroll: true });
    } else if (previousPanel.current) {
      const tool = previousPanel.current;
      const selector = lastTrigger.current === "rail-" + tool && mode !== "single" ? "rail-" + tool : tool;
      const target = document.querySelector<HTMLElement>('[data-open-tool="' + selector + '"]');
      if (target) target.focus({ preventScroll: true });
      else keyboardFocus(".phone-identity");
      lastTrigger.current = undefined;
    }
    previousPanel.current = isPanel ? screen : null;
  }, [screen, isPanel, mode]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"]')) return;
      const s = useApp.getState();
      const command = event.metaKey || event.ctrlKey,
        key = event.key.toLowerCase();
      const typing = (event.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable="true"]');
      if (command && key === "k") {
        if (mode === "single") {
          s.setScreen("library");
          keyboardFocus("#lib-text");
        } else {
          if (isPanel) back();
          keyboardFocus(".desk-query input");
        }
      } else if (command && event.shiftKey && key === "f") {
        s.setScreen("search");
        keyboardFocus(".chat-search");
      } else if (event.altKey && (key === "arrowup" || key === "arrowdown")) {
        const rows = visibleChats(s);
        if (!rows.length) return;
        const i = rows.findIndex((row) => row.conversationId === s.activeConversationId);
        const next = i < 0 ? 0 : (i + (key === "arrowdown" ? 1 : -1) + rows.length) % rows.length;
        openChat(rows[next].conversationId);
        if (mode === "single") keyboardFocus(".phone-identity");
        else document.querySelectorAll<HTMLButtonElement>(".desk-chat")[next]?.focus();
      } else if (key === "f3" && (s.screen === "search" || s.searchView.inContext)) {
        const { result, cursor } = s.searchView;
        if (!result?.hits.length) return;
        const target =
          cursor < 0
            ? event.shiftKey
              ? result.hits.length - 1
              : 0
            : Math.min(result.hits.length - 1, Math.max(0, cursor + (event.shiftKey ? -1 : 1)));
        s.openMatch(target, document.querySelector("[data-results]")?.scrollTop);
      } else if (key === "escape") {
        if (document.activeElement?.matches(".desk-query input") && s.libraryFilter.text)
          s.setLibraryFilter({ text: "" });
        else if (isPanel) back();
        else if (s.searchView.inContext) s.setScreen("search");
        else if (s.selectMode) s.toggleSelectMode();
        else return;
      } else if (key === "?" && !typing) setHelp(true);
      else return;
      event.preventDefault();
    };
    const shortcuts = () => setHelp(true);
    window.addEventListener("keydown", handle);
    window.addEventListener("reader-shortcuts", shortcuts);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("reader-shortcuts", shortcuts);
    };
  }, [mode, isPanel]);
  return (
    <div
      className="desk"
      onFocusCapture={(event) => {
        if (!isPanel) lastTrigger.current = event.target.dataset.openTool;
      }}
      data-mode={mode}
      data-panel={isPanel ? screen : undefined}
    >
      {!isPanel && mode !== "single" ? (
        <>
          <Rail screen={screen} />
          <ChatList shortcuts={() => setHelp(true)} />
        </>
      ) : null}
      {!isPanel ? (
        <section className="desk-reader" aria-label="Conversation reader">
          <Conversation />
        </section>
      ) : null}
      <Presence>{isPanel ? (
        <section
          ref={side}
          className="desk-panel"
          aria-label={screen === "gallery" ? "Media panel" : screen === "export" ? "Export panel" : "Search panel"}
          key={screen + "-" + (screen === "search" ? "" : active)}
        >
          {panel}
        </section>
      ) : null}</Presence>
      <Sheet open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts">
        <dl className="desk-shortcuts">
          {keyHelp.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </Sheet>
    </div>
  );
}
