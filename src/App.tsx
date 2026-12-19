import Workspace from "./screens/Workspace";
import {useArchiveRoutes} from "@/components/navigation";
import { resolveStyle } from "@/core/reader";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";
import { useApp, type Screen } from "@/store";
import Landing from "@/screens/Landing";
import Conversation from "@/screens/Conversation";
import SearchScreen from "@/screens/SearchScreen";
import GalleryScreen from "@/screens/GalleryScreen";
import AnalyticsScreen from "@/screens/AnalyticsScreen";
import ExportScreen from "@/screens/ExportScreen";
import SettingsScreen, { AboutView, StorageView, PrivacyView, TermsView } from "@/screens/SettingsScreen";
import { ImportingView, LibraryView, ReviewView } from "@/screens/ImportFlow";
import {
  IconAlert,
  IconCheck,
  IconChats,
  IconClose,
  IconDoc,
  IconGear,
  IconLayers,
  IconMedia,
  IconMoon,
  IconSearch,
  IconSun,
  IconUpload,
} from "@/components/icons";

const FULL_HEIGHT: Screen[] = ["conversation", "search", "gallery", "analytics", "export"];

const HASH_TO_SCREEN: Record<string, Screen> = {
  "": "landing",
  "/": "landing",
  "/import": "importing",
  "/review": "review",
  "/library": "library",
  "/chat": "conversation",
  "/search": "search",
  "/media": "gallery",
  "/analytics": "analytics",
  "/export": "export",
  "/settings": "settings",
  "/storage": "storage",
  "/privacy": "privacy",
  "/terms": "terms",
  "/about": "about",
};

const SCREEN_TO_HASH: Partial<Record<Screen, string>> = {
  landing: "/",
  importing: "/import",
  review: "/review",
  library: "/library",
  conversation: "/chat",
  search: "/search",
  gallery: "/media",
  analytics: "/analytics",
  export: "/export",
  settings: "/settings",
  storage: "/storage",
  privacy: "/privacy",
  terms: "/terms",
  about: "/about",
};

export default function App() {
  const screen = useApp((s) => s.screen);
  const setScreen = useApp((s) => s.setScreen);
  const theme = useApp((s) => s.theme);
  const appearance = useApp((s) => s.appearance);
  // Retain only the navigation flag in this long-lived component. Otherwise the
  // previous React render can keep every message alive after clearing a session.
  const hasChats = useApp((s) => s.conversations.length > 0);
  const toast = useApp((s) => s.toast);
  const setToast = useApp((s) => s.setToast);
  const initializeStoragePreference = useApp((s) => s.initializeStoragePreference);
  const [hashReady, setHashReady] = useState(false);

  useEffect(() => {
    void initializeStoragePreference();
  }, [initializeStoragePreference]);

  const preference=useApp(s=>s.themePreference);
  useEffect(()=>{
    if(preference!=="system" || !window.matchMedia) return;
    const colors=window.matchMedia("(prefers-color-scheme: dark)");
    const refresh=()=>useApp.setState({theme:colors.matches?"dark":"light"});
    refresh();
    colors.addEventListener("change",refresh);
    return ()=>colors.removeEventListener("change",refresh);
  },[preference]);
  useEffect(()=>{
    const view=window.visualViewport;
    if(!view) return;
    const adjust=()=>{
      const style=document.documentElement.style;
      if(view.scale>1.01 || view.height>=window.innerHeight-2){
        style.removeProperty("--view-height"); style.removeProperty("--view-top");
      }else{
        style.setProperty("--view-height",view.height+"px"); style.setProperty("--view-top",view.offsetTop+"px");
      }
    };
    adjust();
    view.addEventListener("resize",adjust);
    view.addEventListener("scroll",adjust);
    return ()=>{view.removeEventListener("resize",adjust);view.removeEventListener("scroll",adjust)};
  },[]);
  // Reflect theme and presentation mode on the root element for CSS variables.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = resolveStyle(appearance,navigator.userAgent,navigator.maxTouchPoints);
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#111b21" : "#fcf5eb");
  }, [theme, appearance]);

  // Hash routing keeps deep links and the back button working on static hosts
  // (GitHub Pages subpaths included) without any server-side rewrites.
  useEffect(() => {
    const apply = () => {
      const raw = window.location.hash.replace(/^#/, "");
      const requested = Object.prototype.hasOwnProperty.call(HASH_TO_SCREEN, raw) ? HASH_TO_SCREEN[raw] : "notfound";
      const state = useApp.getState();
      if (state.importing) return;
      // A reload loses in-memory routes. Offer the explicit restore control.
      const needsChat = ["library", "review", "conversation", "gallery", "search", "analytics", "export"].includes(requested);
      const expired = (needsChat && !state.conversations.length) || (requested === "importing" && !state.failure);
      const destination = expired ? "landing" : requested;
      if (destination !== state.screen) setScreen(destination);
    };
    apply();
    setHashReady(true);
  }, [setScreen]);
  useArchiveRoutes(screen,HASH_TO_SCREEN,SCREEN_TO_HASH,hashReady);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(timer);
  }, [toast, setToast]);

  const hasSession = hasChats && screen !== "importing";
  const fullHeight = FULL_HEIGHT.includes(screen);
  const workspace = hasSession && (screen==="conversation" || screen==="search" || screen==="gallery" || screen==="export");

  return (
    <div className="viewport-shell app-bg flex h-[100dvh] overflow-hidden">
      {hasSession && !workspace ? <SideRail current={screen} /> : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <main key={workspace?"workspace":screen} className={cn("min-h-0 flex-1", fullHeight ? "overflow-hidden" : "thin-scroll overflow-y-auto")}>
          {workspace?<Workspace screen={screen} panel={screen==="conversation"?null:renderScreen(screen)} />:fullHeight ? <div className="h-full">{renderScreen(screen)}</div> : renderScreen(screen)}
        </main>
        {hasSession && !workspace ? <TabBar current={screen} /> : null}
      </div>

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[92px] z-[70] flex justify-center px-4 lg:bottom-6">
          <div role="status" className={cn("toast toast-in pointer-events-auto", toast.tone === "ok" ? "toast-ok" : toast.tone === "warn" ? "toast-warn" : "toast-danger")}>
            <span className="toast-icon mt-0.5 flex-none">{toast.tone === "ok" ? <IconCheck size={16} /> : <IconAlert size={16} />}</span>
            <span className="min-w-0 flex-1 text-[var(--text)]">{toast.text}</span>
            <button
              type="button"
              className="-my-1 -mr-1.5 flex h-7 min-w-7 flex-none items-center justify-center rounded-full text-[var(--text-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              <IconClose size={16} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function renderScreen(screen: Screen) {
  switch (screen) {
    case "landing":
      return <Landing />;
    case "importing":
      return <ImportingView />;
    case "review":
      return <ReviewView />;
    case "library":
      return <LibraryView />;
    case "conversation":
      return <Conversation />;
    case "search":
      return <SearchScreen />;
    case "gallery":
      return <GalleryScreen />;
    case "analytics":
      return <AnalyticsScreen />;
    case "export":
      return <ExportScreen />;
    case "settings":
      return <SettingsScreen />;
    case "storage":
      return <StorageView />;
    case "privacy":
      return <PrivacyView />;
    case "terms":
      return <TermsView />;
    case "about":
      return <AboutView />;
    default:
      return <NotFound />;
  }
}

function NotFound() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-5 py-20 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-ink)]">
        <IconAlert size={24} />
      </span>
      <h1 className="mt-5 text-[clamp(1.75rem,4.4vw,2.5rem)]">404</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-2)]">
        This screen does not exist. Nothing was lost — your session, if you had one, is untouched.
      </p>
      <button type="button" className="btn btn-primary mt-6" onClick={() => setScreen("landing")}>
        <IconUpload size={16} /> Back to import
      </button>
    </div>
  );
}

const NAV_ITEMS: { id: Screen; label: string; icon: typeof IconChats }[] = [
  { id: "conversation", label: "Chat", icon: IconChats },
  { id: "search", label: "Search", icon: IconSearch },
  { id: "gallery", label: "Media", icon: IconMedia },
  { id: "export", label: "Export", icon: IconDoc },
  { id: "settings", label: "Settings", icon: IconGear },
];

function TabBar({ current }: { current: Screen }) {
  const setScreen = useApp((s) => s.setScreen);
  const conversations = useApp((s) => s.conversations);
  const activeConversationId = useApp((s) => s.activeConversationId);

  return (
    <nav className="flex-none border-t border-[var(--line)] bg-[var(--surface)] lg:hidden safe-bottom" aria-label="Primary">
      <ul className="flex items-stretch">
        {NAV_ITEMS.map((item) => {
          const active = current === item.id;
          return (
            <li key={item.id} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  if (item.id === "conversation" && !activeConversationId && conversations[0]) {
                    useApp.getState().setActiveConversation(conversations[0].id);
                  }
                  setScreen(item.id);
                }}
                className="tab-item"
                aria-current={active ? "page" : undefined}
              >
                <span className="tab-pill">
                  <item.icon size={19} />
                </span>
                <span className="text-[12px] font-semibold tracking-[0.01em]">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SideRail({ current }: { current: Screen }) {
  const setScreen = useApp((s) => s.setScreen);
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  const conversations = useApp((s) => s.conversations);
  const activeConversationId = useApp((s) => s.activeConversationId);
  const activeDoc = conversations.find((c) => c.id === activeConversationId);

  return (
    <aside className="hidden w-[256px] flex-none flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:flex">
      <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3.5">
        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--action)] text-[var(--on-action)]">
          <IconChats size={16} />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            Export Reconstructor
          </span>
          <span className="block text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--text-3)]">local only</span>
        </span>
      </div>

      <nav className="thin-scroll flex-1 overflow-y-auto p-2" aria-label="Primary">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const active = current === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setScreen(item.id)}
                  aria-current={active ? "page" : undefined}
                  className="nav-item"
                >
                  <item.icon size={18} />
                  {item.label}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="my-3 border-t border-[var(--line)]" />
        <ul className="space-y-0.5">
          <li>
            <button
              type="button"
              onClick={() => setScreen("review")}
              aria-current={current === "review" ? "page" : undefined}
              className="nav-item"
            >
              <IconLayers size={20} /> Detection & inventory
            </button>
          </li>
          {conversations.length > 1 ? (
            <li>
              <button
                type="button"
                onClick={() => setScreen("library")}
                aria-current={current === "library" ? "page" : undefined}
                className="nav-item"
              >
                <IconChats size={20} /> Conversations ({conversations.length})
              </button>
            </li>
          ) : null}
          <li>
            <button
              type="button"
              onClick={() => setScreen("landing")}
              className="nav-item"
            >
              <IconUpload size={20} /> Import another
            </button>
          </li>
        </ul>
      </nav>

      {activeDoc ? (
        <div className="border-t border-[var(--line)] px-3 py-2.5">
          <div className="truncate text-[12px] font-semibold">{activeDoc.title}</div>
          <div className="truncate text-[12px] text-[var(--text-3)]">
            {activeDoc.importSummary.messageCount.toLocaleString()} records · {activeDoc.participants.length} participants
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-3 py-2.5">
        <span className="text-[12px] text-[var(--text-3)]">No network calls</span>
        <button
          type="button"
          className="icon-btn h-8 w-8"
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
        >
          {theme === "light" ? <IconMoon size={16} /> : <IconSun size={16} />}
        </button>
      </div>
    </aside>
  );
}
