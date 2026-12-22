import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "@/store";

export function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

// Keep the previous visual content only for its exit. It cannot receive
// pointer or keyboard events, and a quick reopen cancels the pending removal.
export function Presence({ children }: { children: ReactNode }) {
  const last = useRef<ReactNode>(null);
  const [, remove] = useState(0);
  const present = Boolean(children);
  // A fresh entry during an exit must remount its controls. Otherwise the old
  // inert search results cannot restore focus, and inputs retain stale values.
  const [entry, setEntry] = useState({ present, key: 0 });
  if (entry.present !== present) setEntry({ present, key: entry.key + (present ? 1 : 0) });
  useLayoutEffect(() => {
    if (present) {
      last.current = children;
      return;
    }
    if (!last.current) return;
    const finish = () => {
      last.current = null;
      remove((n) => n + 1);
    };
    if (reducedMotion()) return finish();
    const timer = window.setTimeout(finish, 185);
    return () => window.clearTimeout(timer);
  }, [present, children]);
  if (!present && !last.current) return null;
  return (
    <div
      key={entry.key}
      className={present ? "motion-slot" : "motion-slot exiting"}
      inert={!present}
      aria-hidden={!present || undefined}
    >
      {present ? children : last.current}
    </div>
  );
}

// The initial loader is inline in index.html, before the app bundle. A route
// change starts the top bar immediately and releases it after the new view paints.
// The cap on font readiness avoids blocking on a damaged or unavailable font.
export function usePageMotion(screen: string) {
  const progress = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const active = useApp((s) => s.activeConversationId);
  useLayoutEffect(
    () =>
      useApp.subscribe((next, previous) => {
        if (next.screen === previous.screen && next.activeConversationId === previous.activeConversationId) return;
        progress.current?.classList.add("running");
      }),
    [],
  );

  useLayoutEffect(() => {
    const node = main.current;
    const bar = progress.current;
    if (!node || !bar) return;
    let alive = true;
    let frame = 0;
    let timer = 0;
    let animation: Animation | undefined;
    bar.classList.add("running");
    bar.setAttribute("aria-hidden", "false");
    node.setAttribute("aria-busy", "true");
    if (!reducedMotion()) {
      // Leave an outgoing panel visible above the newly mounted reader.
      const entering = node.querySelector<HTMLElement>(".desk-reader") ?? node;
      animation = entering.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: screen === "landing" ? 360 : 240,
        easing: "cubic-bezier(.22,.61,.36,1)",
      });
    }
    const finish = () => {
      if (!alive) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          bar.classList.remove("running");
          bar.setAttribute("aria-hidden", "true");
          node.setAttribute("aria-busy", "false");
        });
      });
    };
    if (document.fonts?.status === "loading") {
      const fallback = new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, 1200);
      });
      void Promise.race([document.fonts.ready, fallback]).then(finish, finish);
    } else finish();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      animation?.cancel();
    };
  }, [screen, active]);
  return { progress, main };
}
