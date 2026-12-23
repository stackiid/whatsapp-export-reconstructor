import { create } from "zustand";
import { changeLink, type LinkChoice } from "@/core/mediaLinks";
import { archiveUsage } from "@/core/associate";
import { registry } from "@/core/resources";
import {
  archiveIdFor,
  ImportCancelled,
  runImport,
  toFailure,
  STAGE_ORDER,
  STAGE_LABELS,
  type ImportContext,
  type PerSourceOverride,
} from "@/core/pipeline";
import { readSource } from "@/core/source";
import { runSteps } from "@/core/importWork";
import { buildFailureReport, buildHealthReport, type ArchiveHealthReport } from "@/core/health";
import {
  clearStored,
  loadArchive,
  loadState,
  removeStoredArchive,
  saveArchive,
  saveRelatedState,
  saveState,
  storageAvailable,
} from "@/core/storage";
import {
  applied,
  hasChanges,
  packMarks,
  recoverMarks,
  reparseSource,
  restoreMarks,
  reviewKey,
  sanitizeReview,
} from "@/core/review";
import {
  setReadingPosition as setReadingPositionPure,
  toggleMark,
  touchOpened,
  type MarkKind,
  type MarksState,
} from "@/core/marks";
import { addHistory, sanitizeHistory } from "@/core/searchHistory";
import {
  byConversation,
  type ReaderAnchor,
  type RecordRef,
  EMPTY_LIBRARY_FILTER,
  type LibraryFilter,
  type LibrarySort,
} from "@/core/workspace";
import {
  PAGE_SIZE,
  parseQuery,
  type MatchSet,
  buildIndexSteps,
  EMPTY_FILTERS,
  type SearchFilters,
  type SearchIndex,
} from "@/core/search";
import {
  DEFAULT_LIMITS,
  type ArchiveEntry,
  type ArchiveInventory,
  type ArchiveIntegrity,
  type ChatDocument,
  type DateOrder,
  type ImportFailure,
  type ImportTimings,
  type Platform,
  type ResourceLimits,
  type StageState,
} from "@/core/types";

export type Screen =
  | "landing"
  | "importing"
  | "review"
  | "library"
  | "conversation"
  | "search"
  | "gallery"
  | "analytics"
  | "export"
  | "storage"
  | "settings"
  | "privacy"
  | "terms"
  | "about"
  | "permissions"
  | "contact"
  | "notfound";

import type { Appearance } from "@/core/reader";
export type { Appearance };
export type Theme = "light" | "dark";
export type StorageMode = "memory" | "indexeddb";

export interface ArchiveRecord {
  id: string;
  fileName: string;
  fileSize: number;
  sha256?: string;
  status: "imported" | "duplicate" | "failed" | "cancelled";
  /** ISO time this record was created in the current session. */
  importedAt?: string;
  /** Set when status is "duplicate": the file name of the archive it duplicates. */
  duplicateOf?: string;
  failure?: ImportFailure;
  conversationIds: string[];
  entryIds: string[];
  report?: ArchiveHealthReport;
  retry?: { file: File; companions: File[]; replaceId?: string };
  diagnostics?: string[];
  stages?: StageState[];
}

function aggregateArchiveTotals(inventories: ArchiveInventory[], conversationCount: number): ArchiveAggregateTotals {
  return inventories.reduce<ArchiveAggregateTotals>(
    (total, inventory) => ({
      archiveCount: total.archiveCount + 1,
      conversationCount,
      entryCount: total.entryCount + inventory.entries.length,
      mediaCount: total.mediaCount + inventory.mediaEntries.length,
      totalUncompressedBytes: total.totalUncompressedBytes + inventory.totalUncompressedBytes,
    }),
    { archiveCount: 0, conversationCount, entryCount: 0, mediaCount: 0, totalUncompressedBytes: 0 },
  );
}

const initialStages = (): StageState[] =>
  STAGE_ORDER.map((id) => ({ id, label: STAGE_LABELS[id], status: "pending", progress: null }));

export interface ArchiveAggregateTotals {
  archiveCount: number;
  conversationCount: number;
  entryCount: number;
  mediaCount: number;
  totalUncompressedBytes: number;
}

interface SessionData {
  fileName: string;
  inventory: ArchiveInventory | null;
  inventoriesByArchive: Record<string, ArchiveInventory>;
  timingsByArchive: Record<string, ImportTimings>;
  activeArchiveId: string | null;
  aggregateTotals: ArchiveAggregateTotals;
  conversations: ChatDocument[];
  entriesById: Map<string, ArchiveEntry>;
  unmatchedMedia: ArchiveEntry[];
  timings: ImportTimings | null;
  importDiagnostics: string[];
  indexes: Record<string, SearchIndex>;
  archives: ArchiveRecord[];
}

const emptySession = (): SessionData => ({
  fileName: "",
  inventory: null,
  inventoriesByArchive: {},
  timingsByArchive: {},
  activeArchiveId: null,
  aggregateTotals: { archiveCount: 0, conversationCount: 0, entryCount: 0, mediaCount: 0, totalUncompressedBytes: 0 },
  conversations: [],
  entriesById: new Map(),
  unmatchedMedia: [],
  timings: null,
  importDiagnostics: [],
  indexes: {},
  archives: [],
});

function emptyChoices() {
  return {
    meId: undefined as string | undefined,
    keepLeft: false,
    localLabels: {} as Record<string, string>,
    selectedIds: [] as string[],
    selectMode: false,
    redactMessageIds: [] as string[],
    redaction: {
      phrases: "",
      sharing: false,
      redactParticipants: [] as string[],
      nameParts: true,
      redactPhones: false,
      redactEmails: false,
      redactSource: false,
      redactFrom: "",
      redactTo: "",
      redactAttachments: [] as string[],
    },
  };
}
type Choices = ReturnType<typeof emptyChoices>;

function freshSearch() {
  return {
    result: null as MatchSet | null,
    page: 0,
    cursor: -1,
    scrollTop: 0,
    inContext: false,
    origin: null as string | null,
    preview: undefined as ReaderAnchor | undefined,
  };
}
type SearchView = ReturnType<typeof freshSearch>;

/** The top-level fields project only the active chat for the reader and exporter. */
function updateChoices(state: AppState, patch: Partial<Choices>) {
  const id = state.activeConversationId;
  if (!id) return {};
  const active = { ...(state.choices[id] ?? emptyChoices()), ...patch };
  return { ...active, choices: { ...state.choices, [id]: active } };
}

interface AppState extends SessionData, Choices {
  choices: Record<string, Choices>;
  anchors: Record<string, ReaderAnchor>;
  rememberAnchor: (id: string, point: ReaderAnchor) => void;
  searchView: SearchView;
  updateSearch: (patch: Partial<SearchView>) => void;
  openMatch: (cursor: number, scrollTop?: number) => void;
  leaveSearch: () => void;
  selectMatches: (refs: readonly RecordRef[]) => void;
  setRedaction: (patch: Partial<Choices["redaction"]>) => void;
  keepAllLeft: () => void;
  setLocalLabel: (sender: string, label: string) => void;
  screen: Screen;
  previousScreen: Screen;
  theme: Theme;
  themePreference: Theme | "system";
  originalText: boolean;
  appearance: Appearance;
  storageMode: StorageMode;
  storageAvailable: boolean;
  storagePreferenceReady: boolean;
  storageNote: string | null;
  persistedArchiveId: string | null;
  savedFileName: string | null;
  savedFileBytes: number | null;
  storageBusy: boolean;
  saveOnDevice: (id: string, expectedId?: string | null) => Promise<boolean>;
  retryImport: (id: string) => Promise<void>;
  attachCompanions: (id: string, companions: File[]) => Promise<void>;
  linkAttachment: (docId: string, refId: string, choice: LinkChoice) => Promise<boolean>;
  companionsByArchive: Record<string, File[]>;
  limits: ResourceLimits;
  overrides: Record<string, PerSourceOverride>;

  marks: MarksState;
  heldMarks: MarksState;
  reviewMarks: (id: string, recover: boolean) => Promise<void>;
  searchScope: "active" | "all";
  /** Folded search terms highlighted in the reader after jumping from a search result. */
  readerHighlight: string[];
  rememberSearches: boolean;
  searchHistory: string[];
  librarySort: LibrarySort;
  libraryFilter: LibraryFilter;
  showPreviews:boolean;
  listScroll:number|null;
  galleryViews: Record<string,{tab:string;category:string;counts:boolean;limit:number;scroll:number}>;
  exportScroll:Record<string,number>;

  importing: boolean;
  stages: StageState[];
  failure: ImportFailure | null;
  file: File | null;
  /** Every archive file in this session (kept so overrides can re-parse them). */
  files: File[];
  fileByArchive: Record<string, File>;
  batch: { total: number; index: number } | null;
  cancelRequested: boolean;

  activeConversationId: string | null;
  focusMessageId: string | null;
  reviewAttachmentId: string | null;
  reviewAttachment: (id: string) => void;
  flashMessageId: string | null;
  filters: SearchFilters;
  viewerAttachmentId: string | null;
  toast: { text: string; tone: "ok" | "warn" | "danger" } | null;

  setScreen: (screen: Screen) => void;
  setTheme: (theme: Theme | "system") => void;
  setAppearance: (appearance: Appearance) => void;
  setStorageMode: (mode: StorageMode) => Promise<void>;
  setLimits: (limits: Partial<ResourceLimits>) => void;
  setMe: (id: string | undefined) => void;
  setFilters: (filters: Partial<SearchFilters>) => void;
  setActiveConversation: (id: string, keepSearch?: boolean) => void;
  setFocusMessage: (id: string | null) => void;
  setViewer: (attachmentId: string | null) => void;
  toggleSelectMode: () => void;
  toggleSelected: (id: string) => void;
  setSelection: (ids: string[]) => void;
  clearSelection: () => void;
  setToast: (toast: AppState["toast"]) => void;
  setOverride: (archiveId: string, sourcePath: string, override: PerSourceOverride) => void;

  toggleRedactMessage: (messageId: string) => void;
  clearRedactMessages: () => void;
  toggleMarkOn: (kind: MarkKind, messageId: string) => void;
  setReadingPosition: (messageId: string) => void;
  setSearchScope: (scope: "active" | "all") => void;
  setReaderHighlight: (terms: string[]) => void;
  setRememberSearches: (on: boolean) => void;
  recordSearch: (query: string) => void;
  clearSearchHistory: () => void;
  setLibrarySort: (sort: LibrarySort) => void;
  setLibraryFilter: (filter: Partial<LibraryFilter>) => void;
  loadPersisted: () => Promise<void>;
  initializeStoragePreference: () => Promise<void>;
  importFile: (file: File) => Promise<void>;
  importFiles: (
    files: File[],
    options?: {
      append?: boolean;
      archiveId?: string;
      companions?: File[];
      replaceId?: string;
      retryId?: string;
    },
  ) => Promise<void>;
  removeArchive: (archiveId: string) => Promise<void>;
  reparse: (docId?: string) => Promise<void>;
  cancelImport: () => void;
  restoreStored: () => Promise<boolean>;
  deleteStoredArchive: () => Promise<void>;
  clearSession: (options?: { alsoClearStorage?: boolean }) => Promise<void>;
}

let currentImport: AbortController | null = null;
let storagePreferencePromise: Promise<void> | null = null;

function sourceMarks(state: AppState, archiveId: string) {
  return packMarks(
    state.conversations.filter((doc) => doc.sourceArchiveId === archiveId),
    state.marks,
    state.heldMarks,
  );
}

function sourceSettings(state: AppState, archiveId: string) {
  return Object.fromEntries(
    state.conversations.filter((doc) => doc.sourceArchiveId === archiveId).map((doc) => [reviewKey(doc), applied(doc)]),
  );
}

function persistMarks(get: () => AppState): void {
  const state = get();
  const id = state.persistedArchiveId;
  if (!id || state.activeArchiveId !== id || state.storageBusy) return;
  void saveRelatedState(id, { marks: sourceMarks(state, id) }).then((ok) => {
    if (!ok && get().persistedArchiveId === id) setStorageFailure(get, "Reader marks could not be saved to browser storage.");
  });
}

function persistHistory(get: () => AppState): void {
  const state = get();
  const id = state.persistedArchiveId;
  if (!id || state.storageBusy) return;
  void saveRelatedState(id, { "remember-searches": state.rememberSearches, "search-history": state.searchHistory }).then(
    (ok) => {
      if (!ok && get().persistedArchiveId === id)
        setStorageFailure(get, "Search history could not be saved to browser storage.");
    },
  );
}

function setStorageFailure(get: () => AppState, message: string): void {
  get().setToast({ text: message, tone: "danger" });
  useApp.setState({ storageNote: message });
}

export const useApp = create<AppState>()((set, get) => ({
  ...emptySession(),
  screen: "landing",
  previousScreen: "landing",
  theme: globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  themePreference: "system",
  originalText: false,
  appearance: "automatic",
  storageMode: "memory",
  storageAvailable: false,
  storagePreferenceReady: false,
  storageNote: null,
  persistedArchiveId: null,
  savedFileName: null,
  savedFileBytes: null,
  storageBusy: false,
  companionsByArchive: {},
  limits: DEFAULT_LIMITS,
  ...emptyChoices(),
  choices: {},
  anchors: {},
  searchView: freshSearch(),
  overrides: {},
  marks: {},
  heldMarks: {},
  searchScope: "active",
  readerHighlight: [],
  rememberSearches: false,
  searchHistory: [],
  librarySort: "import-date",
  libraryFilter: EMPTY_LIBRARY_FILTER,
  showPreviews:false, listScroll:null, galleryViews:{}, exportScroll:{},

  importing: false,
  stages: initialStages(),
  failure: null,
  file: null,
  files: [],
  fileByArchive: {},
  batch: null,
  cancelRequested: false,

  activeConversationId: null,
  reviewAttachmentId: null,
  focusMessageId: null,
  flashMessageId: null,
  filters: EMPTY_FILTERS,
  viewerAttachmentId: null,
  toast: null,

  setScreen: (screen) => set((s) => screen===s.screen?{}:({
    screen, previousScreen:s.screen,reviewAttachmentId:null,viewerAttachmentId:null,
    ...(screen==="library" || screen==="landing" ? {showPreviews:false}:{}),
  })),
  reviewAttachment: (id) => set((s) => ({ screen: "gallery", previousScreen: s.screen, reviewAttachmentId: id })),
  setTheme: (themePreference) => set({themePreference, theme: themePreference === "system"
    ? (globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light") : themePreference }),
  setAppearance: (appearance) => set({ appearance }),

  setStorageMode: async (mode) => {
    if (get().storageBusy) return;
    if (mode === "indexeddb") {
      const available = await storageAvailable();
      if (!available || !(await saveState("storage-mode", true))) {
        setStorageFailure(get, "Browser storage is unavailable. You can keep reading in memory.");
        return;
      }
      set({
        storageMode: mode,
        storageAvailable: true,
        storagePreferenceReady: true,
        storageNote: "Choose Save on this device to store a source.",
      });
    } else {
      try {
        await clearStored();
        set({
          storageMode: "memory",
          storagePreferenceReady: true,
          persistedArchiveId: null,
          savedFileName: null,
          savedFileBytes: null,
          storageNote: "Saved data removed. Open chats remain in this tab.",
        });
      } catch (err) {
        setStorageFailure(
          get,
          `Could not disable persistence because local data could not be deleted: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  },

  saveOnDevice: async (id, expectedId = null) => {
    if (!get().storagePreferenceReady) await get().initializeStoragePreference();
    const state = get();
    const file = state.fileByArchive[id];
    if (!file || state.storageBusy || state.importing) return false;
    if (state.persistedArchiveId !== expectedId) {
      setStorageFailure(get, "A saved copy already exists. Confirm replacement first.");
      return false;
    }
    set({ storageBusy: true });
    const outcome = await saveArchive(file, id, {
      expectedId,
      marks: sourceMarks(state, id),
      review: sourceSettings(state, id),
      rememberSearches: state.rememberSearches,
      history: state.searchHistory,
    });
    if (!outcome.ok) {
      set({ storageBusy: false });
      setStorageFailure(get, `Could not save this file. ${outcome.error ?? "Storage unavailable."} Open chats are unchanged.`);
      return false;
    }
    set({
      storageBusy: false,
      storageMode: "indexeddb",
      storageAvailable: true,
      savedFileName: file.name,
      savedFileBytes: file.size,
      persistedArchiveId: id,
      storageNote: state.inventoriesByArchive[id]?.validZip
        ? "Saved the ZIP and its attachments on this device."
        : "Saved the TXT only. Choose its companion files again after reopening.",
    });
    return true;
  },

  setLimits: (limits) => set((s) => ({ limits: { ...s.limits, ...limits } })),
  setMe: (id) => set((s) => updateChoices(s, { meId: id, keepLeft: false })),
  setLocalLabel: (sender, label) =>
    set((s) => {
      const localLabels = { ...s.localLabels };
      if (label) localLabels[sender] = label;
      else delete localLabels[sender];
      return updateChoices(s, { localLabels });
    }),
  keepAllLeft: () => set((s) => updateChoices(s, { meId: undefined, keepLeft: true })),
  setRedaction: (patch) => set((s) => updateChoices(s, { redaction: { ...s.redaction, ...patch } })),
  rememberAnchor: (id, point) =>
    set((s) => (s.indexes[id]?.byId.has(point.messageId) ? { anchors: { ...s.anchors, [id]: point } } : {})),
  setFilters: (patch) =>
    set((s) => ({
      filters: { ...s.filters, ...patch },
      searchView: { ...freshSearch(), origin: s.searchView.origin },
      readerHighlight: [],
    })),
  updateSearch: (patch) => set((s) => ({ searchView: { ...s.searchView, ...patch } })),
  openMatch: (cursor, scrollTop) => {
    const s = get(),
      hit = s.searchView.result?.hits[cursor];
    if (!hit || s.indexes[hit.conversationId]?.byId.get(hit.messageId)?.sequence !== hit.sequence) return;
    if (s.activeConversationId !== hit.conversationId) s.setActiveConversation(hit.conversationId, true);
    set({
      searchView: {
        ...s.searchView,
        preview: undefined,
        cursor,
        page: Math.floor(cursor / PAGE_SIZE),
        scrollTop: scrollTop ?? -1,
        origin: s.searchView.origin ?? s.activeConversationId,
        inContext: true,
      },
      readerHighlight: parseQuery(s.filters.query),
      focusMessageId: hit.messageId,
      flashMessageId: hit.messageId,
      previousScreen: s.screen,
      screen: "conversation",
    });
  },
  leaveSearch: () => {
    const s = get(),
      origin = s.searchView.origin;
    if (origin && origin !== s.activeConversationId) s.setActiveConversation(origin, true);
    set({
      searchView: { ...s.searchView, inContext: false, origin: null, preview: undefined },
      readerHighlight: [],
      focusMessageId: null,
      flashMessageId: null,
      screen: "conversation",
      previousScreen: "search",
    });
  },
  selectMatches: (refs) =>
    set((s) => {
      const groups = byConversation(refs);
      const choices = { ...s.choices };
      for (const doc of s.conversations) {
        if (s.searchScope === "active" && doc.id !== s.activeConversationId) continue;
        const ids = [...new Set(groups.get(doc.id) ?? [])].filter((id) => s.indexes[doc.id]?.byId.has(id));
        choices[doc.id] = { ...(choices[doc.id] ?? emptyChoices()), selectedIds: ids, selectMode: ids.length > 0 };
      }
      return { choices, ...choices[s.activeConversationId ?? ""] };
    }),

  setActiveConversation: (id, keepSearch = false) => {
    const state = get();
    if (!state.indexes[id]) return;
    const archiveId = state.archives.find((archive) => archive.conversationIds.includes(id))?.id ?? state.activeArchiveId;
    const opened = touchOpened(state.marks, id, new Date().toISOString());
    set({
      marks: opened,
      activeConversationId: id,
      activeArchiveId: archiveId,
      fileName: archiveId
        ? (state.archives.find((archive) => archive.id === archiveId)?.fileName ?? state.fileName)
        : state.fileName,
      file: archiveId ? (state.fileByArchive[archiveId] ?? state.file) : state.file,
      inventory: archiveId ? (state.inventoriesByArchive[archiveId] ?? null) : null,
      timings: archiveId ? (state.timingsByArchive[archiveId] ?? null) : null,
      reviewAttachmentId: null,
      focusMessageId: null,
      flashMessageId: null,
      viewerAttachmentId: null,
      ...(state.choices[id] ?? emptyChoices()),
      ...(!keepSearch
        ? { filters: EMPTY_FILTERS, searchScope: "active" as const, searchView: freshSearch(), readerHighlight: [] }
        : {}),
    });
    persistMarks(get);
  },

  setFocusMessage: (id) => set({ focusMessageId: id, flashMessageId: id }),
  setViewer: (attachmentId) => set({ viewerAttachmentId: attachmentId }),

  toggleSelectMode: () =>
    set((s) => updateChoices(s, { selectMode: !s.selectMode, selectedIds: s.selectMode ? [] : s.selectedIds })),
  setSelection: (ids) => set((s) => updateChoices(s, { selectedIds: [...new Set(ids)] })),
  toggleSelected: (id) =>
    set((s) =>
      updateChoices(s, {
        selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id],
      }),
    ),
  clearSelection: () => set((s) => updateChoices(s, { selectedIds: [] })),
  setToast: (toast) => set({ toast }),

  setOverride: (archiveId, sourcePath, override) => {
    const key = `${archiveId}::${sourcePath}`;
    set((s) => ({ overrides: { ...s.overrides, [key]: { ...s.overrides[key], ...override } } }));
  },

  cancelImport: () => {
    if (!currentImport) return;
    currentImport.abort();
    set({ cancelRequested: true });
  },

  toggleRedactMessage: (messageId) =>
    set((s) =>
      updateChoices(s, {
        redactMessageIds: s.redactMessageIds.includes(messageId)
          ? s.redactMessageIds.filter((id) => id !== messageId)
          : [...s.redactMessageIds, messageId],
      }),
    ),
  clearRedactMessages: () => set((s) => updateChoices(s, { redactMessageIds: [] })),

  toggleMarkOn: (kind, messageId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    const marks = toggleMark(get().marks, convId, kind, messageId);
    if (marks === get().marks) {
      set({ toast: { text: "Pin limit reached. Unpin a message first.", tone: "warn" } });
      return;
    }
    set({ marks });
    persistMarks(get);
  },

  setReadingPosition: (messageId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    // Reading position is only remembered when the user opted into local persistence.
    if (!get().persistedArchiveId || get().activeArchiveId !== get().persistedArchiveId) return;
    set({ marks: setReadingPositionPure(get().marks, convId, messageId) });
    persistMarks(get);
  },

  setSearchScope: (scope) =>
    set((s) =>
      scope === s.searchScope
        ? {}
        : {
            searchScope: scope,
            filters: { ...s.filters, participantIds: [] },
            searchView: { ...freshSearch(), origin: scope === "active" ? s.activeConversationId : s.searchView.origin },
            readerHighlight: [],
          },
    ),
  setReaderHighlight: (terms) => set({ readerHighlight: terms }),

  setRememberSearches: (on) => {
    set({ rememberSearches: on, searchHistory: on ? get().searchHistory : [] });
    persistHistory(get);
  },

  recordSearch: (query) => {
    if (!get().rememberSearches) return;
    set({ searchHistory: addHistory(get().searchHistory, query) });
    persistHistory(get);
  },

  clearSearchHistory: () => {
    set({ searchHistory: [] });
    persistHistory(get);
  },

  setLibrarySort: (sort) => set({ librarySort: sort, listScroll: 0 }),
  setLibraryFilter: (filter) => set((s) => ({ listScroll:0, libraryFilter: { ...s.libraryFilter, ...filter } })),

  initializeStoragePreference: async () => {
    if (get().storagePreferenceReady) return;
    if (!storagePreferencePromise) {
      storagePreferencePromise = (async () => {
        const available = await storageAvailable();
        if (!available) {
          set({ storageAvailable: false, storagePreferenceReady: true });
          return;
        }
        const preference = await loadState("storage-mode");
        let stored: Awaited<ReturnType<typeof loadArchive>> = null;
        try {
          stored = await loadArchive();
        } catch (err) {
          set({
            storageNote: `Stored archive status could not be checked: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
        if (preference === true || stored !== null) {
          set({
            storageMode: "indexeddb",
            storageAvailable: true,
            persistedArchiveId: stored?.archiveId ?? null,
            savedFileName: stored?.file.name ?? null,
            savedFileBytes: stored?.file.size ?? null,
          });
          await get().loadPersisted();
        }
        set({ storagePreferenceReady: true, storageAvailable: true });
      })().finally(() => {
        storagePreferencePromise = null;
      });
    }
    const pending = storagePreferencePromise;
    if (pending) await pending;
  },

  loadPersisted: async () => {
    if (get().storageMode !== "indexeddb") return;
    const [review, rawHistory, rawRemember] = await Promise.all([
      loadState("review-v2"),
      loadState("search-history"),
      loadState("remember-searches"),
    ]);
    set((s) => ({
      overrides: { ...sanitizeReview(review, s.persistedArchiveId), ...s.overrides },
      rememberSearches: rawRemember === true ? true : s.rememberSearches,
      searchHistory: rawRemember === true ? sanitizeHistory(rawHistory) : s.searchHistory,
    }));
  },

  importFile: async (file) => get().importFiles([file]),

  importFiles: async (incoming, options = {}) => {
    if (!incoming.length || get().importing || get().storageBusy) return;
    if (options.companions?.length && incoming.length !== 1) {
      set({ toast: { text: "Choose one TXT transcript for the selected media.", tone: "warn" } });
      return;
    }
    // Each input is prepared privately. Publish its resources only once all
    // stages succeed, so failure, retry or correction cannot destroy another chat.
    const first = new AbortController();
    currentImport = first;
    set((state) => ({
      importing: true,
      failure: null,
      file: incoming[0],
      fileName: incoming[0].name,
      batch: { total: incoming.length, index: 0 },
      cancelRequested: false,
      screen: "importing",
      stages: initialStages(),
      archives: state.archives.filter(
        (a) => a.id !== options.retryId && (state.conversations.length > 0 || Boolean(options.retryId)),
      ),
    }));
    if (!get().storagePreferenceReady) await get().initializeStoragePreference();
    let lastFailure: ImportFailure | null = null;
    let duplicates = 0;
    for (const [i, file] of incoming.entries()) {
      const controller = i === 0 ? first : new AbortController();
      currentImport = controller;
      const { signal } = controller;
      const check = () => {
        if (signal.aborted) throw new ImportCancelled();
      };
      const companions = options.companions ?? [];
      const started = Date.now();
      const limits = { ...get().limits };
      set({
        fileName: file.name,
        file,
        stages: initialStages(),
        cancelRequested: signal.aborted,
        batch: { total: incoming.length, index: i },
      });
      const onStage: ImportContext["onStage"] = (stage) => {
        if (signal.aborted) return;
        set((s) => ({
          stages: s.stages.map((old) => {
            if (old.id === stage.id) return stage;
            if (
              stage.status === "active" &&
              (old.status === "active" ||
                (old.status === "pending" && STAGE_ORDER.indexOf(old.id) < STAGE_ORDER.indexOf(stage.id)))
            )
              return { ...old, status: "done", progress: 1 };
            return old;
          }),
        }));
      };
      const reading = (progress: number | null, detail: string) =>
        onStage({ id: "reading", label: STAGE_LABELS.reading, status: "active", progress, detail });
      let integrity: ArchiveIntegrity = {};
      try {
        reading(null, file.name);
        // Only an explicit re-parse of the same File object can reuse its digest.
        const old = options.replaceId ? get().archives.find((a) => a.id === options.replaceId) : undefined;
        const known = old?.sha256 && get().fileByArchive[old.id] === file ? { sha256: old.sha256 } : undefined;
        const prepared = await readSource(
          file,
          companions,
          limits,
          check,
          (done) => {
            reading(done / file.size, `${done.toLocaleString()} bytes read`);
          },
          known,
        );
        integrity = prepared.integrity;
        const readMs = Date.now() - started;
        check();
        const archiveId = old?.id ?? options.archiveId ?? archiveIdFor(file, integrity.sha256);
        const duplicate = get().archives.find(
          (a) =>
            a.status === "imported" &&
            a.id !== old?.id &&
            (a.id === archiveId || (integrity.sha256 && a.sha256 === integrity.sha256)),
        );
        if (duplicate) {
          duplicates += 1;
          set((s) => ({
            archives: [
              ...s.archives,
              {
                id: `duplicate-${archiveIdFor(file)}`,
                fileName: file.name,
                fileSize: file.size,
                status: "duplicate",
                sha256: integrity.sha256,
                duplicateOf: duplicate.fileName,
                conversationIds: [],
                entryIds: [],
              },
            ],
          }));
          continue;
        }
        let commit: (() => void) | undefined;
        // Adding companions must not silently confirm a pending date or origin choice.
        const overrides = old ? sourceSettings(get(), archiveId) : get().overrides;
        const result = await runImport({
          file,
          archiveId,
          prepared,
          companions,
          limits,
          overrides,
          onStage,
          signal,
          stageResources: (publish) => {
            commit = publish;
          },
        });
        check();
        const indexes: Record<string, SearchIndex> = {};
        for (const doc of result.conversations) indexes[doc.id] = await runSteps(buildIndexSteps(doc.messages), check);
        const restored =
          !old && get().persistedArchiveId === archiveId
            ? restoreMarks(result.conversations, await loadState("marks"))
            : undefined;
        result.timings.readMs = readMs;
        result.timings.totalMs = Date.now() - started;
        const report = buildHealthReport(result);
        onStage({ id: "preparing", label: STAGE_LABELS.preparing, status: "done", progress: 1, detail: "Ready" });
        check();
        const record: ArchiveRecord = {
          id: archiveId,
          fileName: file.name,
          fileSize: file.size,
          sha256: integrity.sha256,
          status: "imported",
          importedAt: old?.importedAt ?? new Date().toISOString(),
          conversationIds: result.conversations.map((doc) => doc.id),
          entryIds: result.inventory.entries.map((e) => e.id),
          report,
          diagnostics: result.diagnostics,
          stages: get().stages,
        };
        if (old) registry.releaseArchive(old.id, old.entryIds);
        commit!();
        set((s) => {
          const archives = old ? s.archives.map((a) => (a.id === old.id ? record : a)) : [...s.archives, record];
          const inventoriesByArchive = { ...s.inventoriesByArchive, [archiveId]: result.inventory };
          const timingsByArchive = { ...s.timingsByArchive, [archiveId]: result.timings };
          const fileByArchive = { ...s.fileByArchive, [archiveId]: file };
          const entriesById = new Map(s.entriesById);
          const nextIndexes = { ...s.indexes };
          if (old) {
            for (const id of old.entryIds) entriesById.delete(id);
            for (const id of old.conversationIds) delete nextIndexes[id];
          }
          for (const entry of result.inventory.entries) entriesById.set(entry.id, entry);
          const conversations = [
            ...s.conversations.filter((doc) => doc.sourceArchiveId !== archiveId),
            ...result.conversations,
          ];
          const activeArchiveId = s.activeArchiveId ?? archiveId;
          const activeConversationId = conversations.some((doc) => doc.id === s.activeConversationId)
            ? s.activeConversationId
            : result.conversations[0].id;
          return {
            searchView: freshSearch(),
            readerHighlight: [],
            ...(activeConversationId !== s.activeConversationId
              ? (s.choices[activeConversationId ?? ""] ?? emptyChoices())
              : {}),
            ...(restored ? { marks: { ...s.marks, ...restored.marks }, heldMarks: { ...s.heldMarks, ...restored.held } } : {}),
            inventory: inventoriesByArchive[activeArchiveId],
            timings: timingsByArchive[activeArchiveId],
            inventoriesByArchive,
            timingsByArchive,
            activeArchiveId,
            activeConversationId,
            archives,
            conversations,
            aggregateTotals: aggregateArchiveTotals(Object.values(inventoriesByArchive), conversations.length),
            entriesById,
            indexes: { ...nextIndexes, ...indexes },
            fileByArchive,
            files: archives.filter((a) => a.status === "imported").map((a) => fileByArchive[a.id]),
            companionsByArchive: { ...s.companionsByArchive, [archiveId]: companions },
            unmatchedMedia: [...s.unmatchedMedia.filter((entry) => entry.archiveId !== archiveId), ...result.unmatchedMedia],
            importDiagnostics: archives.flatMap((a) => a.diagnostics ?? []),
          };
        });
      } catch (err) {
        const failure = toFailure(err);
        lastFailure = failure;
        set((s) => {
          const stages = s.stages.map(
            (stage): StageState => (stage.status === "active" ? { ...stage, status: "failed" } : stage),
          );
          const failed: ArchiveRecord = {
            id: `attempt-${archiveIdFor(file)}`,
            fileName: file.name,
            fileSize: file.size,
            sha256: integrity.sha256,
            status: failure.code === "cancelled" ? "cancelled" : "failed",
            failure,
            stages,
            retry: { file, companions, replaceId: options.replaceId },
            conversationIds: [],
            entryIds: [],
            report: failure.code === "cancelled" ? undefined : buildFailureReport(file, integrity, failure),
          };
          return { stages, archives: [...s.archives, failed] };
        });
      }
    }
    currentImport = null;
    const state = get();
    if (duplicates) set({ toast: { text: `Skipped ${duplicates} already open file(s).`, tone: "warn" } });
    const selected = state.activeArchiveId ? state.fileByArchive[state.activeArchiveId] : null;
    const total = state.conversations.length;
    set({
      importing: false,
      batch: null,
      cancelRequested: false,
      file: selected ?? state.file,
      fileName: selected?.name ?? state.fileName,
      failure: total === 0 ? lastFailure : null,
      screen: !total ? "importing" : total > 1 || state.archives.length > 1 ? "library" : "conversation",
    });
  },

  retryImport: async (id) => {
    const retry = get().archives.find((a) => a.id === id)?.retry;
    if (!retry) return;
    await get().importFiles([retry.file], {
      append: true,
      retryId: id,
      replaceId: retry.replaceId,
      companions: retry.companions,
    });
  },

  attachCompanions: async (id, files) => {
    const state = get();
    const file = state.fileByArchive[id];
    if (!file || state.inventoriesByArchive[id]?.validZip) return;
    await get().importFiles([file], { replaceId: id, companions: files });
  },

  removeArchive: async (archiveId) => {
    if (get().storageBusy || get().importing) return;
    if (get().persistedArchiveId === archiveId) {
      await get().deleteStoredArchive();
      if (get().persistedArchiveId === archiveId) return;
    }
    const state = get();
    const record = state.archives.find((archive) => archive.id === archiveId);
    if (!record) return;
    registry.releaseArchive(archiveId, record.entryIds);
    const gone = new Set(record.conversationIds);
    const entriesById = new Map(state.entriesById);
    for (const id of record.entryIds) entriesById.delete(id);
    const indexes = { ...state.indexes };
    for (const id of gone) delete indexes[id];
    const conversations = state.conversations.filter((conversation) => !gone.has(conversation.id));
    const archives = state.archives.filter((archive) => archive.id !== archiveId && archive.retry?.replaceId !== archiveId);
    const companionsByArchive = { ...state.companionsByArchive };
    delete companionsByArchive[archiveId];
    const files = state.files.filter((file) => state.fileByArchive[archiveId] !== file);
    const fileByArchive = { ...state.fileByArchive };
    delete fileByArchive[archiveId];
    const inventoriesByArchive = { ...state.inventoriesByArchive };
    delete inventoriesByArchive[archiveId];
    const timingsByArchive = { ...state.timingsByArchive };
    delete timingsByArchive[archiveId];
    const marks = { ...state.marks };
    const heldMarks = { ...state.heldMarks };
    for (const id of gone) {
      delete marks[id];
      delete heldMarks[id];
    }
    const overrides = Object.fromEntries(Object.entries(state.overrides).filter(([key]) => !key.startsWith(`${archiveId}::`)));
    const nextArchiveId =
      state.activeArchiveId === archiveId
        ? (archives.find((archive) => archive.status === "imported")?.id ?? null)
        : state.activeArchiveId;
    const selectedInventory = nextArchiveId ? (inventoriesByArchive[nextArchiveId] ?? null) : null;
    const selectedTimings = nextArchiveId ? (timingsByArchive[nextArchiveId] ?? null) : null;
    const importedArchives = archives.filter((archive) => archive.status === "imported");
    const changed = nextArchiveId !== state.activeArchiveId;
    const activeConversationId = changed
      ? (conversations.find((d) => d.sourceArchiveId === nextArchiveId)?.id ?? null)
      : state.activeConversationId;
    const choices = { ...state.choices },
      galleryViews = { ...state.galleryViews }, exportScroll = {...state.exportScroll},
      anchors = { ...state.anchors };
    for (const id of gone) {
      delete choices[id];
      delete anchors[id]; delete galleryViews[id]; delete exportScroll[id];
    }
    set({
      choices,
      anchors, galleryViews, exportScroll,
      searchView: freshSearch(),
      readerHighlight: [],
      filters: EMPTY_FILTERS,
      ...(changed
        ? {
            ...(choices[activeConversationId ?? ""] ?? emptyChoices()),
            focusMessageId: null,
            flashMessageId: null,
            viewerAttachmentId: null,
            reviewAttachmentId: null,
          }
        : {}),
      marks,
      heldMarks,
      companionsByArchive,
      importDiagnostics: archives.flatMap((a) => a.diagnostics ?? []),
      conversations,
      entriesById,
      indexes,
      overrides,
      archives,
      files,
      fileByArchive,
      inventoriesByArchive,
      timingsByArchive,
      activeArchiveId: nextArchiveId,
      fileName: nextArchiveId ? (archives.find((archive) => archive.id === nextArchiveId)?.fileName ?? "") : "",
      file: nextArchiveId ? (fileByArchive[nextArchiveId] ?? null) : null,
      persistedArchiveId: state.persistedArchiveId,
      inventory: selectedInventory,
      timings: selectedTimings,
      aggregateTotals: aggregateArchiveTotals(
        importedArchives
          .map((archive) => inventoriesByArchive[archive.id])
          .filter((value): value is ArchiveInventory => Boolean(value)),
        conversations.length,
      ),
      unmatchedMedia: state.unmatchedMedia.filter((entry) => entry.archiveId !== archiveId),
      activeConversationId,
      screen:
        state.screen === "conversation" && state.activeConversationId && gone.has(state.activeConversationId)
          ? "library"
          : state.screen,
      toast: { text: `Removed ${record.fileName} from this session.`, tone: "ok" },
    });
    if (!importedArchives.length) {
      const last = archives.find((a) => a.retry);
      if (last) {
        set({ screen: "importing", file: last.retry!.file, fileName: last.fileName, failure: last.failure });
      } else {
        await get().clearSession({ alsoClearStorage: false });
      }
    }
  },

  linkAttachment: async (docId, refId, choice) => {
    const initial = get();
    const doc = initial.conversations.find((d) => d.id === docId);
    if (!doc?.sourceArchiveId || initial.importing) return false;
    const archiveId = doc.sourceArchiveId;
    const inventory = initial.inventoriesByArchive[archiveId];
    const source = initial.archives.find((a) => a.id === archiveId);
    if (!inventory || !source) return false;
    try {
      const result = await changeLink(doc, inventory, initial.entriesById, refId, choice, initial.indexes[docId]);
      if (!result) return false;
      const { next, search, removedId, added } = result;
      const state = get();
      if (!state.conversations.includes(doc) || state.importing || state.inventoriesByArchive[archiveId] !== inventory) {
        if ("failed" in choice && !state.importing && state.inventoriesByArchive[archiveId] === inventory) {
          return state.linkAttachment(docId, refId, choice);
        }
        throw new Error("The conversation changed. Choose the file again.");
      }
      // Concurrent device picks from different chats share the archive quota.
      if (added && state.entriesById !== initial.entriesById) {
        return state.linkAttachment(docId, refId, choice);
      }
      const conversations = state.conversations.map((d) => (d.id === docId ? next : d));
      const local = conversations.filter((d) => d.sourceArchiveId === archiveId);
      const unmatchedMedia = archiveUsage(inventory, local).unreferenced;
      const report = buildHealthReport({
        archiveId,
        inventory,
        conversations: local,
        unmatchedMedia,
        timings: state.timingsByArchive[archiveId],
        diagnostics: source.diagnostics ?? [],
        detectionBySource: {},
        integrity: { sha256: source.sha256, unavailableReason: source.report?.archive?.sha256Unavailable },
        parser: { id: "whatsapp", version: "2.1.0" },
      });
      const entriesById = new Map(state.entriesById);
      const entryIds = source.entryIds.filter((id) => id !== removedId);
      if (removedId) {
        entriesById.delete(removedId);
        registry.releaseLoose(removedId);
      }
      if (added && "file" in choice) {
        entriesById.set(added.id, added);
        entryIds.push(added.id);
        registry.registerLoose(new Map([[added.id, choice.file]]));
      }
      set({
        ...("failed" in choice && state.filters.mediaState !== "unsupported-media"
          ? {}
          : { searchView: freshSearch(), readerHighlight: [] }),
        conversations,
        entriesById,
        indexes: { ...state.indexes, [docId]: search },
        archives: state.archives.map((a) => (a.id === archiveId ? { ...a, report, entryIds } : a)),
        unmatchedMedia: [...state.unmatchedMedia.filter((e) => e.archiveId !== archiveId), ...unmatchedMedia],
        ...("failed" in choice
          ? {}
          : {
              toast: {
                text:
                  "undo" in choice ? "Automatic matching restored." : "Linked for this session. The source text is unchanged.",
                tone: "ok" as const,
              },
            }),
      });
      return true;
    } catch (error) {
      if (!("failed" in choice))
        set({ toast: { text: error instanceof Error ? error.message : "Could not link this file.", tone: "danger" } });
      return false;
    }
  },

  reviewMarks: async (id, recover) => {
    const state = get(),
      doc = state.conversations.find((d) => d.id === id);
    if (!doc || !state.heldMarks[id]) return;
    const heldMarks = { ...state.heldMarks };
    delete heldMarks[id];
    const marks = { ...state.marks };
    if (recover) marks[id] = recoverMarks(doc, state.heldMarks[id], marks[id]);
    set({ heldMarks, marks });
    const owner = doc.sourceArchiveId;
    if (owner && owner === state.persistedArchiveId) {
      const ok = await saveRelatedState(owner, { marks: sourceMarks(get(), owner) });
      if (!ok) setStorageFailure(get, "Could not save the mark review. The original saved marks are unchanged.");
    }
  },

  reparse: async (docId) => {
    const start = get();
    if (start.importing || start.storageBusy) return;
    const changed = start.conversations.filter(
      (doc) => (!docId || docId === doc.id) && hasChanges(doc, start.overrides[reviewKey(doc)]),
    );
    if (!changed.length) return;
    set({ importing: true });
    const updates = new Map<string, ChatDocument>();
    const indexes: Record<string, SearchIndex> = {};
    const check = () => {
      if (get().conversations !== start.conversations) throw new Error("The open chats changed. Review your selection again.");
    };
    try {
      for (const doc of changed) {
        const next = await reparseSource(doc, start.overrides[reviewKey(doc)], check);
        indexes[doc.id] = await runSteps(buildIndexSteps(next.messages), check);
        updates.set(doc.id, next);
      }
      check();
      const conversations = start.conversations.map((doc) => updates.get(doc.id) ?? doc);
      const archives = start.archives.map((archive) => {
        if (!archive.conversationIds.some((id) => updates.has(id))) return archive;
        const archiveId = archive.id;
        const report = buildHealthReport({
          archiveId,
          inventory: start.inventoriesByArchive[archiveId],
          conversations: conversations.filter((doc) => doc.sourceArchiveId === archiveId),
          unmatchedMedia: start.unmatchedMedia.filter((e) => e.archiveId === archiveId),
          timings: start.timingsByArchive[archiveId],
          detectionBySource: {},
          diagnostics: archive.diagnostics ?? [],
          integrity: { sha256: archive.sha256, unavailableReason: archive.report?.archive?.sha256Unavailable },
          parser: { id: "whatsapp", version: "2.1.0" },
        });
        return { ...archive, report };
      });
      set({
        searchView: freshSearch(),
        readerHighlight: [],
        conversations,
        archives,
        indexes: { ...start.indexes, ...indexes },
        screen: docId ? "review" : conversations.length > 1 ? "library" : "conversation",
        toast: { text: "Review applied. Record boundaries and marks are unchanged.", tone: "ok" },
      });
      const id = start.persistedArchiveId;
      if (id && changed.some((d) => d.sourceArchiveId === id)) {
        const ok = await saveRelatedState(id, { "review-v2": sourceSettings(get(), id) });
        if (!ok) setStorageFailure(get, "Applied for this session only. The saved settings could not be updated.");
      }
    } catch (error) {
      set({
        toast: {
          text: error instanceof Error ? error.message : "Review failed. Your previous chat is unchanged.",
          tone: "danger",
        },
      });
    } finally {
      set({ importing: false });
    }
  },

  restoreStored: async () => {
    let stored: Awaited<ReturnType<typeof loadArchive>>;
    try {
      stored = await loadArchive();
    } catch (err) {
      set({
        toast: {
          text: `The stored archive could not be read: ${err instanceof Error ? err.message : String(err)}`,
          tone: "danger",
        },
      });
      return false;
    }
    if (!stored) {
      set({
        persistedArchiveId: null,
        savedFileName: null,
        savedFileBytes: null,
        storageMode: "memory",
        toast: { text: "The saved file is no longer in this browser.", tone: "warn" },
      });
      return false;
    }
    set({
      storageMode: "indexeddb",
      storageAvailable: true,
      persistedArchiveId: stored.archiveId,
      savedFileName: stored.file.name,
      savedFileBytes: stored.file.size,
    });
    await get().loadPersisted();
    if (!get().fileByArchive[stored.archiveId]) await get().importFiles([stored.file], { archiveId: stored.archiveId });
    return Boolean(get().fileByArchive[stored.archiveId]);
  },

  deleteStoredArchive: async () => {
    const id = get().persistedArchiveId;
    if (get().storageBusy || !id) return;
    set({ storageBusy: true });
    const result = await removeStoredArchive(id);
    set({ storageBusy: false });
    if (!result.ok || !result.removed) {
      setStorageFailure(
        get,
        `Could not remove the stored archive. ${result.error ?? "The saved copy changed. Reload to check its status."}`,
      );
      return;
    }
    set({
      persistedArchiveId: null,
      savedFileName: null,
      savedFileBytes: null,
      storageMode: "memory",
      rememberSearches: false,
      searchHistory: [],
      storageNote: "Saved file, saved marks and search history deleted. Open chats stay in memory.",
      toast: { text: "Saved copy deleted.", tone: "ok" },
    });
  },

  clearSession: async (options) => {
    if (get().storageBusy || get().importing) return;
    const shouldClearStorage = options?.alsoClearStorage ?? get().storageMode === "indexeddb";
    if (shouldClearStorage) {
      set({ storageBusy: true });
      try {
        await clearStored();
      } catch (err) {
        setStorageFailure(
          get,
          `Local data could not be deleted. Your open chats were kept. ${err instanceof Error ? err.message : String(err)}`,
        );
        return;
      } finally {
        set({ storageBusy: false });
      }
    }
    registry.revokeAll();
    set({
      ...emptySession(),
      file: null,
      files: [],
      fileByArchive: {},
      persistedArchiveId: shouldClearStorage ? null : get().persistedArchiveId,
      savedFileName: shouldClearStorage ? null : get().savedFileName,
      savedFileBytes: shouldClearStorage ? null : get().savedFileBytes,
      storageMode: shouldClearStorage ? "memory" : get().storageMode,
      companionsByArchive: {},
      cancelRequested: false,
      readerHighlight: [],
      filters: EMPTY_FILTERS,
      searchScope: "active",
      libraryFilter: EMPTY_LIBRARY_FILTER,
  showPreviews:false, listScroll:null, galleryViews:{}, exportScroll:{},
      flashMessageId: null,
      rememberSearches: false,
      toast: null,
      batch: null,
      importing: false,
      failure: null,
      stages: initialStages(),
      screen: "landing",
      activeConversationId: null,
      ...emptyChoices(),
      choices: {},
      anchors: {},
      searchView: freshSearch(),
      overrides: {},
      marks: {},
      heldMarks: {},
      searchHistory: [],
      viewerAttachmentId: null,
      reviewAttachmentId: null,
      focusMessageId: null,
      storageNote: shouldClearStorage ? "All local app data cleared." : null,
    });
  },
}));

export function useActiveDoc(): ChatDocument | null {
  const conversations = useApp((s) => s.conversations);
  const activeId = useApp((s) => s.activeConversationId);
  return conversations.find((c) => c.id === activeId) ?? null;
}

export function useActiveIndex(): SearchIndex | null {
  const indexes = useApp((s) => s.indexes);
  const activeId = useApp((s) => s.activeConversationId);
  return activeId ? (indexes[activeId] ?? null) : null;
}

export function formatPlatform(platform: Platform): string {
  return platform === "unknown"
    ? "Not determined"
    : platform === "web"
      ? "WhatsApp Web"
      : platform === "ios"
        ? "iOS"
        : "Android";
}

export function formatDateOrder(order: DateOrder): string {
  return order === "unknown" ? "Not determined" : order;
}
