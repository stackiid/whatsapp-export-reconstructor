import { reducedMotion } from "@/components/motion";
import { useLayoutEffect, useRef, useState } from "react";
import { useApp } from "@/store";
import type { ChatDocument } from "@/core/types";
import type { SearchIndex } from "@/core/search";
import { type ReaderAnchor, WINDOW_SIZE, windowStart } from "@/core/workspace";

function firstVisible(root: HTMLElement): ReaderAnchor | undefined {
  const top = root.getBoundingClientRect().top;
  for (const row of root.querySelectorAll<HTMLElement>('[id^="msg-"]')) {
    const bounds = row.getBoundingClientRect();
    if (bounds.bottom > top) return { messageId: row.id.slice(4), offset: Math.round(bounds.top - top) };
  }
}

function restore(root: HTMLElement, point: ReaderAnchor | undefined) {
  if (!point) return;
  const row = document.getElementById("msg-" + point.messageId);
  if (!row || !root.contains(row)) return;
  // Scroll positions can be quantized by the browser. Round each endpoint, not their difference.
  const delta = Math.round(row.getBoundingClientRect().top - root.getBoundingClientRect().top) - point.offset;
  if (delta !== 0) root.scrollTop += delta;
}

/** A sliding, overlapping slice. Anchor the actual row, never estimate bubble heights. */
export function useReaderWindow(doc: ChatDocument | null, index: SearchIndex | null) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const focus = useApp((s) => s.focusMessageId);
  const context = useApp((s) => s.searchView.inContext);
  const id = doc?.id;
  const anchor = useRef(
    context ? useApp.getState().searchView.preview : id ? useApp.getState().anchors[id] : undefined,
  );
  const [start, setStart] = useState(() => {
    const seq =
      index?.byId.get(focus ?? anchor.current?.messageId ?? "")?.sequence ??
      Math.max(0, (index?.totalMessages ?? 0) - 1);
    const savedStart = anchor.current?.start;
    // Preserve the same preceding rows on return, including fractional layout units.
    if (!focus && savedStart !== undefined && savedStart <= seq && seq < savedStart + WINDOW_SIZE) return savedStart;
    return windowStart(index?.totalMessages ?? 0, seq);
  });
  const [currentDay, setCurrentDay] = useState<string>();
  const [away, setAway] = useState(false);
  const pinned = useRef(!focus && !anchor.current);
  const savedPoint = useRef(false);
  const interacted = useRef(false);
  const [travelling, setTravelling] = useState(false);
  const moving = useRef(false);

  function goLatest() {
    if (!doc || !index || moving.current) return;
    interacted.current = true;
    if (reducedMotion()) {
      useApp.getState().setFocusMessage(doc.messages[doc.messages.length - 1].id);
      return;
    }
    moving.current = true;
    setTravelling(true);
  }

  // For a long jump the reader appends only the tail of the transcript.
  // Preserve the current rows until the final window can take their place.
  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!travelling || !root || !index) return;
    const from = root.scrollTop;
    const distance = Math.max(0, root.scrollHeight - root.clientHeight - from);
    const duration = Math.min(650, 250 + Math.sqrt(distance) * 4);
    let started: number | undefined;
    let frame = 0;
    const finish = (interrupted: boolean) => {
      if (!moving.current) return;
      moving.current = false;
      cancelAnimationFrame(frame);
      if (!interrupted) root.scrollTop = root.scrollHeight;
      pinned.current = !interrupted;
      savedPoint.current = true;
      anchor.current = firstVisible(root);
      const position = anchor.current && index.byId.get(anchor.current.messageId)?.sequence;
      if (!interrupted || (position !== undefined && position >= start + WINDOW_SIZE)) {
        setStart(windowStart(index.totalMessages, interrupted ? position! : index.totalMessages - 1));
      }
      setTravelling(false);
    };
    const cancel = () => finish(true);
    const advance = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      const eased = progress * progress * (3 - 2 * progress);
      root.scrollTop = from + (root.scrollHeight - root.clientHeight - from) * eased;
      if (progress < 1) frame = requestAnimationFrame(advance);
      else finish(false);
    };
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const event of inputs) root.addEventListener(event, cancel, { passive: true });
    frame = requestAnimationFrame(advance);
    return () => {
      cancelAnimationFrame(frame);
      for (const event of inputs) root.removeEventListener(event, cancel);
    };
  }, [travelling, start, index]);

  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!root || !id || !index || !doc || travelling) return;
    const pos = focus ? index.byId.get(focus)?.sequence : undefined;
    if (pos !== undefined) {
      const next = windowStart(index.totalMessages, pos);
      if (next !== start) {
        setStart(next);
        return;
      }
      const row = document.getElementById("msg-" + focus);
      if (pos === 0) root.scrollTop = 0;
      else if (pos === index.totalMessages - 1) root.scrollTop = root.scrollHeight;
      else if (row) {
        const rect = row.getBoundingClientRect();
        root.scrollTop +=
          rect.top - root.getBoundingClientRect().top - Math.max(12, (root.clientHeight - rect.height) / 2);
      }
      // Consume the jump once, independently of later resizes or scrolling.
      useApp.setState({ focusMessageId: null });
    } else if (pinned.current && start + WINDOW_SIZE >= index.totalMessages) root.scrollTop = root.scrollHeight;
    else restore(root, anchor.current);

    let timer: number | undefined;
    const capture = () => {
      const atEnd = start + WINDOW_SIZE >= index.totalMessages;
      const remaining = root.scrollHeight - root.scrollTop - root.clientHeight;
      pinned.current = atEnd && remaining <= 3;
      setAway(!atEnd || remaining > 48);
      anchor.current = firstVisible(root);
      if (anchor.current) anchor.current.start = start;
      const sequence = index.byId.get(anchor.current?.messageId ?? "")?.sequence;
      const day = sequence === undefined ? undefined : doc.messages[sequence]?.timestampIso?.slice(0, 10);
      const label = day ? root.querySelector<HTMLElement>('[data-day="' + day + '"]') : null;
      setCurrentDay(
        day && (!label || label.getBoundingClientRect().bottom < root.getBoundingClientRect().top) ? day : undefined,
      );
      return sequence;
    };
    capture();
    const geometry = () => [root.clientWidth, root.clientHeight, root.scrollHeight].join("/");
    let measured = geometry();
    const reflow = () => {
      if (pinned.current) root.scrollTop = root.scrollHeight;
      else restore(root, anchor.current);
      measured = geometry();
      capture();
    };
    const onScroll = () => {
      // During rotation a pending scroll event can arrive before ResizeObserver.
      // In that case the old top row still describes the user's reading position.
      if (geometry() !== measured) {
        reflow();
        return;
      }
      const sequence = capture();
      if (sequence === undefined) return;
      if (interacted.current) savedPoint.current = true;
      const earlier = start > 0 && root.scrollTop < 480;
      const later =
        start + WINDOW_SIZE < index.totalMessages && root.scrollHeight - root.scrollTop - root.clientHeight < 480;
      if (earlier || later) setStart(windowStart(index.totalMessages, sequence));
      window.clearTimeout(timer);
      if (!context && interacted.current)
        timer = window.setTimeout(() => {
          const state = useApp.getState();
          if (
            state.activeConversationId === id &&
            anchor.current &&
            state.persistedArchiveId &&
            state.marks[id]?.readingPosition !== anchor.current.messageId
          )
            state.setReadingPosition(anchor.current.messageId);
        }, 500);
    };
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            if (geometry() !== measured) reflow();
          })
        : null;
    observer?.observe(root);
    for (const row of root.querySelectorAll<HTMLElement>("[data-record], [data-intro]")) observer?.observe(row);
    // The first scroll can be our own initial jump. Do not overwrite a saved position.
    if (focus) interacted.current = true;
    const noteMovement = () => {
      interacted.current = true;
    };
    for (const kind of ["wheel", "pointerdown", "touchstart", "keydown"])
      root.addEventListener(kind, noteMovement, { passive: true });
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      for (const kind of ["wheel", "pointerdown", "touchstart", "keydown"])
        root.removeEventListener(kind, noteMovement);
      root.removeEventListener("scroll", onScroll);
    };
  }, [id, doc, index, focus, start, context, travelling]);

  useLayoutEffect(
    () => () => {
      if (!id || !anchor.current) return;
      const state = useApp.getState();
      if (!state.indexes[id]) return;
      if (context) {
        if (state.searchView.inContext && state.activeConversationId === id)
          state.updateSearch({ preview: anchor.current });
        return;
      }
      state.rememberAnchor(id, anchor.current);
      if (
        savedPoint.current &&
        state.activeConversationId === id &&
        state.persistedArchiveId &&
        state.marks[id]?.readingPosition !== anchor.current.messageId
      )
        state.setReadingPosition(anchor.current.messageId);
    },
    [id, context],
  );
  return { scrollRef, start, currentDay, away, goLatest, travelling };
}
