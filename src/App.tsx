import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";
import { useApp, type Screen } from "@/store";
import Landing from "@/screens/Landing";
import Conversation from "@/screens/Conversation";
import SearchScreen from "@/screens/SearchScreen";
import GalleryScreen from "@/screens/GalleryScreen";
import AnalyticsScreen from "@/screens/AnalyticsScreen";
import ExportScreen from "@/screens/ExportScreen";
import SettingsScreen, { AboutView, PrivacyView, TermsView } from "@/screens/SettingsScreen";
import { ImportingView, LibraryView, ReviewView } from "@/screens/ImportFlow";
import {
  IconAlert,
  IconChats,
  IconClose,
  IconDoc,
  IconGear,
  IconGrid,
  IconInfo,
  IconLayers,
  IconMoon,
  IconSearch,
  IconSun,
  IconTrash,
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
  privacy: "/privacy",
  terms: "/terms",
  about: "/about",
};

export default function App() {
  const screen = useApp((s) => s.screen);
  const setScreen = useApp((s) => s.setScreen);
  const theme = useApp((s) => s.theme);
  const appearance = useApp((s) => s.appearance);
  const conversations = useApp((s) => s.conversations);
  const toast = useApp((s) => s.toast);
  const setToast = useApp((s) => s.setToast);
  const clearSession = useApp((s) => s.clearSession);
  const initializeStoragePreference = useApp((s) => s.initializeStoragePreference);
  const [hashReady, setHashReady] = useState(false);

  useEffect(() => {
    void initializeStoragePreference();
  }, [initializeStoragePreference]);

  // Reflect theme and presentation mode on the root element for CSS variables.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = appearance;
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0a1210" : "#00806a");
  }, [theme, appearance]);

  // Hash routing keeps deep links and the back button working on static hosts
  // (GitHub Pages subpaths included) without any server-side rewrites.
  useEffect(() => {
    const apply = () => {
      const raw = window.location.hash.replace(/^#/, "");
      const next = HASH_TO_SCREEN[raw];
      if (next) setScreen(next);
    };
    apply();
    setHashReady(true);
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, [setScreen]);

  useEffect(() => {
    if (!hashReady) return;
    const target = SCREEN_TO_HASH[screen] ?? "/";
    if (window.location.hash.replace(/^#/, "") !== target) {
      window.location.hash = target;
    }
  }, [screen, hashReady]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(timer);
  }, [toast, setToast]);

  const hasSession = conversations.length > 0;
  const fullHeight = FULL_HEIGHT.includes(screen);

  return (
    <div className="app-bg flex h-[100dvh] overflow-hidden">
      {hasSession ? <SideRail current={screen} /> : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <main className={cn("min-h-0 flex-1", fullHeight ? "overflow-hidden" : "thin-scroll overflow-y-auto")}>
          {fullHeight ? <div className="h-full">{renderScreen(screen)}</div> : renderScreen(screen)}
        </main>
        {hasSession ? <TabBar current={screen} /> : null}
      </div>

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[86px] z-[70] flex justify-center px-4 lg:bottom-6">
          <div
            role="status"
            className={cn(
              "fade-in pointer-events-auto flex max-w-[520px] items-start gap-2.5 rounded-[var(--radius)] border px-3.5 py-2.5 text-[13.2px] shadow-[var(--shadow-2)]",
              toast.tone === "ok"
                ? "border-[var(--ok)]/40 bg-[var(--ok-soft)] text-[var(--ok)]"
                : toast.tone === "warn"
                  ? "border-[var(--warn)]/40 bg-[var(--warn-soft)] text-[var(--warn)]"
                  : "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]",
            )}
          >
            <span className="mt-0.5 flex-none">{toast.tone === "ok" ? <IconInfo size={16} /> : <IconAlert size={16} />}</span>
            <span className="text-[var(--text-2)]">{toast.text}</span>
            <button type="button" className="ml-1 flex-none text-[var(--text-3)] hover:text-[var(--text)]" onClick={() => setToast(null)} aria-label="Dismiss notification">
              <IconClose size={15} />
            </button>
          </div>
        </div>
      ) : null}

      {hasSession ? (
        <button
          type="button"
          onClick={() => void clearSession()}
          className="fixed right-3 top-3 z-[65] hidden items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-3)] shadow-[var(--shadow-1)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] xl:flex"
          aria-label="Clear session and release all local resources"
          title="Clear session and release all local resources"
        >
          <IconTrash size={14} /> Clear session
        </button>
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
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-ink)]">
        <IconAlert size={26} />
      </span>
      <h1 className="mt-5 text-[clamp(2rem,9vw,2.8rem)]">404</h1>
      <p className="mt-2 text-[14.4px] leading-relaxed text-[var(--text-2)]">
        This screen does not exist. Nothing was lost — your session, if you had one, is untouched.
      </p>
      <button type="button" className="btn btn-primary mt-6" onClick={() => setScreen("landing")}>
        <IconUpload size={17} /> Back to import
      </button>
    </div>
  );
}

const NAV_ITEMS: { id: Screen; label: string; icon: typeof IconChats }[] = [
  { id: "conversation", label: "Chat", icon: IconChats },
  { id: "search", label: "Search", icon: IconSearch },
  { id: "gallery", label: "Media", icon: IconGrid },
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
            <li key={item.id} className="flex-1">
              <button
                type="button"
                onClick={() => {
                  if (item.id === "conversation" && !activeConversationId && conversations[0]) {
                    useApp.getState().setActiveConversation(conversations[0].id);
                  }
                  setScreen(item.id);
                }}
                className={cn(
                  "relative flex h-[58px] w-full flex-col items-center justify-center gap-1 transition-colors",
                  active ? "text-[var(--brand)]" : "text-[var(--text-3)]",
                )}
                aria-current={active ? "page" : undefined}
              >
                {active ? <span className="absolute inset-x-4 top-0 h-[2.5px] rounded-b-full bg-[var(--brand)]" /> : null}
                <item.icon size={20} />
                <span className="text-[10.6px] font-semibold tracking-[0.02em]">{item.label}</span>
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
    <aside className="hidden w-[236px] flex-none flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:flex">
      <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3.5">
        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-[var(--brand)] text-[var(--on-brand)]">
          <IconChats size={17} />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[13.2px] font-extrabold" style={{ fontFamily: "var(--font-display)" }}>
            Export Reconstructor
          </span>
          <span className="block text-[10.6px] font-semibold uppercase tracking-[0.1em] text-[var(--text-3)]">local only</span>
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
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[13.4px] font-semibold transition-colors",
                    active ? "bg-[var(--brand-soft)] text-[var(--brand-ink)]" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                  )}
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
              className={cn(
                "flex w-full items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[13.4px] font-semibold transition-colors",
                current === "review" ? "bg-[var(--brand-soft)] text-[var(--brand-ink)]" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
              )}
            >
              <IconLayers size={18} /> Detection & inventory
            </button>
          </li>
          {conversations.length > 1 ? (
            <li>
              <button
                type="button"
                onClick={() => setScreen("library")}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[13.4px] font-semibold transition-colors",
                  current === "library" ? "bg-[var(--brand-soft)] text-[var(--brand-ink)]" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                )}
              >
                <IconChats size={18} /> Conversations ({conversations.length})
              </button>
            </li>
          ) : null}
          <li>
            <button
              type="button"
              onClick={() => setScreen("landing")}
              className="flex w-full items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[13.4px] font-semibold text-[var(--text-2)] transition-colors hover:bg-[var(--surface-2)]"
            >
              <IconUpload size={18} /> Import another
            </button>
          </li>
        </ul>
      </nav>

      {activeDoc ? (
        <div className="border-t border-[var(--line)] px-3 py-2.5">
          <div className="truncate text-[12.6px] font-semibold">{activeDoc.title}</div>
          <div className="truncate text-[11.4px] text-[var(--text-3)]">
            {activeDoc.importSummary.messageCount.toLocaleString()} records · {activeDoc.participants.length} participants
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-3 py-2.5">
        <span className="text-[11.4px] text-[var(--text-3)]">No network calls</span>
        <button
          type="button"
          className="icon-btn h-8 w-8"
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
        >
          {theme === "light" ? <IconMoon size={17} /> : <IconSun size={17} />}
        </button>
      </div>
    </aside>
  );
}
