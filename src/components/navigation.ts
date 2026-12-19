import { useEffect, useLayoutEffect, useRef } from "react";
import { useApp, type Screen } from "@/store";

// History contains only anonymous sequence numbers. The lookup is lost on reload.
let serial = 0;
type Layer = { id: number; close: () => void; screen: Screen };
const layers: Layer[] = [];
export function useLayerBack(open: boolean, dismiss: () => void) {
  const action = useRef(dismiss);
  useLayoutEffect(() => {
    action.current = dismiss;
  });
  useEffect(() => {
    if (!open) return;
    const layer = { id: ++serial, close: () => action.current(), screen: useApp.getState().screen };
    layers.push(layer);
    // Allow Strict Mode or an immediate replacement to retire the pending layer.
    queueMicrotask(() => {
      if (!layers.includes(layer)) return;
      const state = { ...history.state, layer: layer.id };
      if (history.state?.layer && !layers.some((item) => item.id === history.state.layer))
        history.replaceState(state, "");
      else history.pushState(state, "");
    });
    return () => {
      const index = layers.indexOf(layer);
      if (index < 0) return;
      layers.splice(index, 1);
      queueMicrotask(() => {
        if (history.state?.layer === layer.id && !layers.length && layer.screen === useApp.getState().screen)
          history.back();
      });
    };
  }, [open]);
}
export function useArchiveRoutes(
  screen: Screen,
  paths: Record<string, Screen>,
  routes: Partial<Record<Screen, string>>,
  ready: boolean,
) {
  const chat = useApp((s) => s.activeConversationId);
  const available = useApp((s) => s.conversations.length > 0);
  const cursor = useApp((s) => (s.screen === "conversation" && s.searchView.inContext ? s.searchView.cursor : -1));
  const stateMap = useRef(new Map<number, { screen: Screen; chat: string | null; cursor: number; message?: string }>());
  useEffect(() => {
    if (!available) stateMap.current.clear();
  }, [available]);
  useLayoutEffect(() => {
    if (!ready || screen === "notfound") return;
    const target = "#" + (routes[screen] ?? "/");
    const previous = stateMap.current.get(history.state?.step);
    const message = cursor < 0 ? undefined : useApp.getState().searchView.result?.hits[cursor]?.messageId;
    if (previous?.screen === screen && previous.chat === chat && location.hash === target) {
      previous.cursor = cursor;
      previous.message = message;
      return;
    }
    const step = ++serial;
    stateMap.current.set(step, { screen, chat, cursor, message });
    if (stateMap.current.size > 500) stateMap.current.delete(stateMap.current.keys().next().value!);
    if (
      !previous ||
      previous.screen === "importing" ||
      history.state?.layer ||
      (previous.screen === screen && screen !== "conversation")
    ) {
      history.replaceState({ step }, "", target);
    } else history.pushState({ step }, "", target);
  }, [screen, chat, ready, routes, cursor]);
  useEffect(() => {
    const navigate = () => {
      const last = layers[layers.length - 1];
      if (last && history.state?.layer !== last.id) {
        layers.pop();
        last.close();
        return;
      }
      const state = useApp.getState();
      if (state.importing) return;
      const path = window.location.hash.slice(1);
      const next = Object.prototype.hasOwnProperty.call(paths, path) ? paths[path] : "notfound";
      const cached = stateMap.current.get(history.state?.step);
      if (
        (next === "importing" && !state.failure) ||
        (!state.conversations.length &&
          ["library", "review", "conversation", "search", "gallery", "analytics", "export"].includes(next))
      ) {
        state.setScreen("landing");
        history.replaceState({}, "", "#/");
        return;
      }
      // Restore a result only while its original hit still belongs to this search.
      const hit = cached && state.searchView.result?.hits[cached.cursor];
      if (
        next === "conversation" &&
        cached?.message &&
        hit?.messageId === cached.message &&
        hit.conversationId === cached.chat
      ) {
        state.openMatch(cached.cursor, state.searchView.scrollTop);
        return;
      }
      if (cached?.chat && cached.chat !== state.activeConversationId && state.indexes[cached.chat]) {
        state.setActiveConversation(cached.chat, state.screen === "search" || next === "search");
      }
      if (
        next === "conversation" &&
        state.screen === "search" &&
        state.searchView.inContext &&
        cached?.chat === state.searchView.origin
      ) {
        state.leaveSearch();
      } else if (state.screen !== next) state.setScreen(next);
    };
    window.addEventListener("popstate", navigate);
    return () => window.removeEventListener("popstate", navigate);
  }, [paths]);
}
