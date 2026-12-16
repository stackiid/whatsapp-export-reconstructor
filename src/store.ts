import { create } from "zustand";
import { registry } from "@/core/resources";
import { archiveIdFor, ImportCancelled, runImport, toFailure, STAGE_ORDER, STAGE_LABELS, type ImportContext, type PerSourceOverride } from "@/core/pipeline";
import { sha256OfBlob } from "@/core/integrity";
import { buildFailureReport, buildHealthReport, type ArchiveHealthReport } from "@/core/health";
import { clearStored, loadArchive, loadState, removeStoredArchive, saveArchive, saveState, storageAvailable } from "@/core/storage";
import { sanitizeMarks, setReadingPosition as setReadingPositionPure, toggleMark, touchOpened, type MarkKind, type MarksState } from "@/core/marks";
import { addHistory, sanitizeHistory } from "@/core/searchHistory";
import { EMPTY_LIBRARY_FILTER, type LibraryFilter, type LibrarySort } from "@/core/workspace";
import { buildIndex, EMPTY_FILTERS, type SearchFilters, type SearchIndex } from "@/core/search";
import {
  DEFAULT_LIMITS,
  type ArchiveEntry,
  type ArchiveInventory,
  type ChatDocument,
  type DateOrder,
  type ImportFailure,
  type ImportTimings,
  type Platform,
  type ResourceLimits,
  type StageId,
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
  | "settings"
  | "privacy"
  | "terms"
  | "about"
  | "notfound";

export type Appearance = "faithful" | "modern";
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
}

function aggregateArchiveTotals(inventories: ArchiveInventory[], conversationCount: number): ArchiveAggregateTotals {
  return inventories.reduce<ArchiveAggregateTotals>((total, inventory) => ({
    archiveCount: total.archiveCount + 1,
    conversationCount,
    entryCount: total.entryCount + inventory.entries.length,
    mediaCount: total.mediaCount + inventory.mediaEntries.length,
    totalUncompressedBytes: total.totalUncompressedBytes + inventory.totalUncompressedBytes,
  }), { archiveCount: 0, conversationCount, entryCount: 0, mediaCount: 0, totalUncompressedBytes: 0 });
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

interface AppState extends SessionData {
  screen: Screen;
  previousScreen: Screen;
  theme: Theme;
  appearance: Appearance;
  storageMode: StorageMode;
  storageAvailable: boolean;
  storagePreferenceReady: boolean;
  storageNote: string | null;
  persistedArchiveId: string | null;
  limits: ResourceLimits;
  meId: string | undefined;
  overrides: Record<string, PerSourceOverride>;

  marks: MarksState;
  /** Message ids whose text is removed in redacted exports. Session-only; never persisted. */
  redactMessageIds: string[];
  searchScope: "active" | "all";
  /** Folded search terms highlighted in the reader after jumping from a search result. */
  readerHighlight: string[];
  rememberSearches: boolean;
  searchHistory: string[];
  librarySort: LibrarySort;
  libraryFilter: LibraryFilter;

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
  flashMessageId: string | null;
  selectMode: boolean;
  selectedIds: string[];
  filters: SearchFilters;
  viewerAttachmentId: string | null;
  toast: { text: string; tone: "ok" | "warn" | "danger" } | null;

  setScreen: (screen: Screen) => void;
  setTheme: (theme: Theme) => void;
  setAppearance: (appearance: Appearance) => void;
  setStorageMode: (mode: StorageMode) => Promise<void>;
  setLimits: (limits: Partial<ResourceLimits>) => void;
  setMe: (id: string | undefined) => void;
  setFilters: (filters: Partial<SearchFilters>) => void;
  setActiveConversation: (id: string) => void;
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
  importFiles: (files: File[], options?: { append?: boolean; archiveId?: string; archiveIds?: string[]; preferredArchiveId?: string; preferredConversationId?: string; preserveOverrides?: boolean }) => Promise<void>;
  removeArchive: (archiveId: string) => Promise<void>;
  reparse: () => Promise<void>;
  cancelImport: () => void;
  restoreStored: () => Promise<boolean>;
  deleteStoredArchive: () => Promise<void>;
  clearSession: (options?: { alsoClearStorage?: boolean }) => Promise<void>;
}

let cancelRef = false;
let hashAbort: AbortController | null = null;
let storagePreferencePromise: Promise<void> | null = null;

function persistMarks(get: () => AppState): void {
  if (get().storageMode !== "indexeddb") return;
  void saveState("marks", get().marks).then((ok) => {
    if (!ok) setStorageFailure(get, "Reader marks could not be saved to browser storage.");
  });
}

function persistHistory(get: () => AppState): void {
  if (get().storageMode !== "indexeddb") return;
  void Promise.all([
    saveState("remember-searches", get().rememberSearches),
    saveState("search-history", get().searchHistory),
  ]).then((results) => {
    if (results.some((ok) => !ok)) setStorageFailure(get, "Search preferences or history could not be saved to browser storage.");
  });
}

function setStorageFailure(get: () => AppState, message: string): void {
  get().setToast({ text: message, tone: "danger" });
  useApp.setState({ storageNote: message });
}

export const useApp = create<AppState>()((set, get) => ({
  ...emptySession(),
  screen: "landing",
  previousScreen: "landing",
  theme: "light",
  appearance: "faithful",
  storageMode: "memory",
  storageAvailable: false,
  storagePreferenceReady: false,
  storageNote: null,
  persistedArchiveId: null,
  limits: DEFAULT_LIMITS,
  meId: undefined,
  overrides: {},
  marks: {},
  redactMessageIds: [],
  searchScope: "active",
  readerHighlight: [],
  rememberSearches: false,
  searchHistory: [],
  librarySort: "import-date",
  libraryFilter: EMPTY_LIBRARY_FILTER,

  importing: false,
  stages: initialStages(),
  failure: null,
  file: null,
  files: [],
  fileByArchive: {},
  batch: null,
  cancelRequested: false,

  activeConversationId: null,
  focusMessageId: null,
  flashMessageId: null,
  selectMode: false,
  selectedIds: [],
  filters: EMPTY_FILTERS,
  viewerAttachmentId: null,
  toast: null,

  setScreen: (screen) => set((s) => ({ screen, previousScreen: s.screen })),
  setTheme: (theme) => set({ theme }),
  setAppearance: (appearance) => set({ appearance }),

  setStorageMode: async (mode) => {
    if (mode === "indexeddb") {
      set({ storageMode: mode, storagePreferenceReady: true });
      const available = await storageAvailable();
      set({ storageAvailable: available });
      if (!available) {
        set({ storageMode: "memory", storageNote: "This browser blocked IndexedDB, so memory-only mode stays on." });
        return;
      }
      const preferenceSaved = await saveState("storage-mode", true);
      if (!preferenceSaved) {
        set({ storageNote: "Local persistence is enabled for this session, but the opt-in preference could not be saved for the next visit." });
      }
      await get().loadPersisted();
      persistMarks(get);
      persistHistory(get);
      const selectedId = get().activeArchiveId;
      const file = selectedId ? get().fileByArchive[selectedId] : undefined;
      if (file && selectedId) {
        const result = await saveArchive(file, selectedId);
        set({
          persistedArchiveId: result.ok ? selectedId : get().persistedArchiveId,
          storageNote: result.ok
            ? preferenceSaved ? "Selected archive stored locally in IndexedDB." : "Archive stored for this session, but the opt-in preference could not be saved for the next visit."
            : `Could not store the archive: ${result.error ?? "unknown error"}`,
        });
      } else {
        set({ storageNote: preferenceSaved ? "Local persistence is on. Select or import an archive to store it in this browser." : "Local persistence is on for this session, but the opt-in preference could not be saved for the next visit." });
      }
    } else {
      try {
        await clearStored();
        set({ storageMode: "memory", storagePreferenceReady: true, persistedArchiveId: null, storageNote: "Memory-only mode. Stored archive and local state deleted from this browser." });
      } catch (err) {
        set({ storageNote: `Could not disable persistence because local data could not be deleted: ${err instanceof Error ? err.message : String(err)}` });
      }
    }
  },

  setLimits: (limits) => set((s) => ({ limits: { ...s.limits, ...limits } })),
  setMe: (id) => set({ meId: id }),
  setFilters: (filters) => set((s) => ({ filters: { ...s.filters, ...filters } })),

  setActiveConversation: (id) => {
    const state = get();
    const doc = state.conversations.find((conversation) => conversation.id === id);
    const archiveId = state.archives.find((archive) => archive.conversationIds.includes(id))?.id ?? state.activeArchiveId;
    const opened = touchOpened(state.marks, id, new Date().toISOString());
    set({
      marks: opened,
      activeConversationId: id,
      activeArchiveId: archiveId,
      fileName: archiveId ? state.archives.find((archive) => archive.id === archiveId)?.fileName ?? state.fileName : state.fileName,
      file: archiveId ? state.fileByArchive[archiveId] ?? state.file : state.file,
      inventory: archiveId ? state.inventoriesByArchive[archiveId] ?? null : null,
      timings: archiveId ? state.timingsByArchive[archiveId] ?? null : null,
      focusMessageId: null,
      selectMode: false,
      selectedIds: [],
      filters: { ...EMPTY_FILTERS },
      meId: doc && doc.participants.length > 0 ? state.meId : undefined,
    });
    if (state.storageMode === "indexeddb" && archiveId) {
      const file = state.fileByArchive[archiveId];
      if (file) {
        void saveArchive(file, archiveId).then((result) => set({
          persistedArchiveId: result.ok ? archiveId : get().persistedArchiveId,
          storageNote: result.ok ? "The selected archive is stored locally in IndexedDB. Other archives remain in memory." : `Could not store the selected archive: ${result.error ?? "unknown error"}`,
        }));
      }
    }
  },

  setFocusMessage: (id) => set({ focusMessageId: id, flashMessageId: id }),
  setViewer: (attachmentId) => set({ viewerAttachmentId: attachmentId }),

  toggleSelectMode: () => set((s) => ({ selectMode: !s.selectMode, selectedIds: s.selectMode ? [] : s.selectedIds })),
  setSelection: (ids) => set({ selectedIds: [...new Set(ids)] }),
  toggleSelected: (id) =>
    set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id] })),
  clearSelection: () => set({ selectedIds: [] }),
  setToast: (toast) => set({ toast }),

  setOverride: (archiveId, sourcePath, override) => {
    const key = `${archiveId}::${sourcePath}`;
    set((s) => ({ overrides: { ...s.overrides, [key]: { ...s.overrides[key], ...override } } }));
  },

  cancelImport: () => {
    cancelRef = true;
    hashAbort?.abort();
    set({ cancelRequested: true });
  },

  toggleRedactMessage: (messageId) =>
    set((s) => ({ redactMessageIds: s.redactMessageIds.includes(messageId) ? s.redactMessageIds.filter((id) => id !== messageId) : [...s.redactMessageIds, messageId] })),
  clearRedactMessages: () => set({ redactMessageIds: [] }),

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
    if (get().storageMode !== "indexeddb") return;
    set({ marks: setReadingPositionPure(get().marks, convId, messageId) });
    persistMarks(get);
  },

  setSearchScope: (scope) => set({ searchScope: scope }),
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

  setLibrarySort: (sort) => set({ librarySort: sort }),
  setLibraryFilter: (filter) => set((s) => ({ libraryFilter: { ...s.libraryFilter, ...filter } })),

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
          set({ storageNote: `Stored archive status could not be checked: ${err instanceof Error ? err.message : String(err)}` });
        }
        if (preference === true || stored !== null) {
          set({ storageMode: "indexeddb", storageAvailable: true, persistedArchiveId: stored?.archiveId ?? null });
          await saveState("storage-mode", true);
          await get().loadPersisted();
        }
        set({ storagePreferenceReady: true });
      })().finally(() => {
        storagePreferencePromise = null;
      });
    }
    const pending = storagePreferencePromise;
    if (pending) await pending;
  },

  loadPersisted: async () => {
    if (get().storageMode !== "indexeddb") return;
    const [rawMarks, rawHistory, rawRemember] = await Promise.all([loadState("marks"), loadState("search-history"), loadState("remember-searches")]);
    const stored = sanitizeMarks(rawMarks);
    set((s) => ({
      marks: { ...stored, ...s.marks },
      rememberSearches: rawRemember === true ? true : s.rememberSearches,
      searchHistory: rawRemember === true ? sanitizeHistory(rawHistory) : s.searchHistory,
    }));
  },

  importFile: async (file) => get().importFiles([file]),

  importFiles: async (incoming, options) => {
    if (!get().storagePreferenceReady) await get().initializeStoragePreference();
    if (incoming.length === 0 || get().importing) return;
    cancelRef = false;
    const append = options?.append === true && get().archives.some((a) => a.status === "imported");
    if (!append) {
      let stored: Awaited<ReturnType<typeof loadArchive>> = null;
      if (get().storageMode === "indexeddb") {
        try {
          stored = await loadArchive();
        } catch (err) {
          set({ toast: { text: `The stored archive could not be checked: ${err instanceof Error ? err.message : String(err)}`, tone: "danger" } });
          return;
        }
      }
      const retainedStoredArchiveId = stored?.archiveId ?? null;
      registry.revokeAll();
      set({
        ...emptySession(),
        files: [],
        fileByArchive: {},
        activeConversationId: null,
        meId: undefined,
        persistedArchiveId: retainedStoredArchiveId,
        overrides: options?.preserveOverrides ? get().overrides : {},
      });
    }
    set({
      fileName: incoming[0].name,
      file: incoming[0],
      importing: true,
      failure: null,
      stages: initialStages(),
      screen: "importing",
      cancelRequested: false,
      batch: { total: incoming.length, index: 0 },
    });

    const onStage: ImportContext["onStage"] = (stage) => {
      set((s) => ({
        stages: s.stages.map((existing) => {
          if (existing.id === stage.id) return stage;
          const currentIndex = STAGE_ORDER.indexOf(stage.id);
          const existingIndex = STAGE_ORDER.indexOf(existing.id as StageId);
          if (stage.status === "active" && existingIndex < currentIndex && existing.status === "pending") {
            return { ...existing, status: "done", progress: 1 };
          }
          return existing;
        }),
      }));
    };

    let lastFailure: ImportFailure | null = null;

    for (let i = 0; i < incoming.length; i += 1) {
      const file = incoming[i];
      if (cancelRef) {
        const rest = incoming.slice(i).map<ArchiveRecord>((f) => ({
          id: `cancelled-${f.name}-${f.size}`,
          fileName: f.name,
          fileSize: f.size,
          status: "cancelled",
          conversationIds: [],
          entryIds: [],
        }));
        lastFailure = toFailure(new ImportCancelled("cancelled"));
        set((s) => ({ archives: [...s.archives, ...rest] }));
        break;
      }
      set({ fileName: file.name, file, stages: initialStages(), batch: { total: incoming.length, index: i } });

      // Hash first: a duplicate is detected before any inspection work is spent on it.
      hashAbort = new AbortController();
      const integrity = await sha256OfBlob(file, hashAbort.signal);
      hashAbort = null;
      if (cancelRef) {
        lastFailure = toFailure(new ImportCancelled("cancelled"));
        set((s) => ({ archives: [...s.archives, { id: `cancelled-${archiveIdFor(file)}-${i}`, fileName: file.name, fileSize: file.size, status: "cancelled", conversationIds: [], entryIds: [] }] }));
        break;
      }
      const archiveId = options?.archiveIds?.[i] ?? (i === 0 && options?.archiveId ? options.archiveId : archiveIdFor(file, integrity.sha256));
      const existing = integrity.sha256 ? get().archives.find((a) => a.sha256 === integrity.sha256 && a.status === "imported") : undefined;
      if (existing) {
        set((s) => ({
          archives: [
            ...s.archives,
            { id: `duplicate-${archiveId}-${i}`, fileName: file.name, fileSize: file.size, sha256: integrity.sha256, status: "duplicate", duplicateOf: existing.fileName, conversationIds: [], entryIds: [] },
          ],
        }));
        continue;
      }

      try {
        const result = await runImport({
          file,
          archiveId,
          sha256: integrity.sha256,
          limits: get().limits,
          overrides: get().overrides,
          onStage,
          shouldCancel: () => cancelRef,
        });

        const entryIds = result.inventory.entries.map((e) => e.id);
        const indexes: Record<string, SearchIndex> = {};
        for (const doc of result.conversations) indexes[doc.id] = buildIndex(doc.messages);
        const record: ArchiveRecord = {
          id: result.archiveId,
          fileName: file.name,
          fileSize: file.size,
          sha256: result.integrity.sha256,
          status: "imported",
          importedAt: new Date().toISOString(),
          conversationIds: result.conversations.map((c) => c.id),
          entryIds,
          report: buildHealthReport(result),
        };
        set((s) => {
          const entriesById = new Map(s.entriesById);
          for (const entry of result.inventory.entries) entriesById.set(entry.id, entry);
          const conversations = [...s.conversations, ...result.conversations];
          return {
            inventory: s.activeArchiveId ? s.inventoriesByArchive[s.activeArchiveId] ?? result.inventory : result.inventory,
            inventoriesByArchive: { ...s.inventoriesByArchive, [result.archiveId]: result.inventory },
            timingsByArchive: { ...s.timingsByArchive, [result.archiveId]: result.timings },
            activeArchiveId: s.activeArchiveId ?? result.archiveId,
            aggregateTotals: aggregateArchiveTotals([...s.archives.filter((archive) => archive.status === "imported").map((archive) => s.inventoriesByArchive[archive.id]).filter((value): value is ArchiveInventory => Boolean(value)), result.inventory], conversations.length),
            conversations,
            entriesById,
            unmatchedMedia: [...s.unmatchedMedia, ...result.unmatchedMedia],
            timings: s.activeArchiveId ? s.timingsByArchive[s.activeArchiveId] ?? result.timings : result.timings,
            importDiagnostics: [...s.importDiagnostics, ...result.diagnostics],
            indexes: { ...s.indexes, ...indexes },
            archives: [...s.archives, record],
            files: [...s.files, file],
            fileByArchive: { ...s.fileByArchive, [result.archiveId]: file },
            activeConversationId: s.activeConversationId ?? result.conversations[0]?.id ?? null,
          };
        });

        if (get().storageMode === "indexeddb" && get().activeArchiveId === result.archiveId) {
          const saved = await saveArchive(file, result.archiveId);
          set({ persistedArchiveId: saved.ok ? result.archiveId : get().persistedArchiveId, storageNote: saved.ok ? "Selected archive stored locally in IndexedDB. Other archives remain in memory." : `Local storage failed: ${saved.error ?? "unknown error"}` });
        } else if (get().storageMode === "indexeddb") {
          set({ storageNote: "The selected archive remains stored locally. Newly appended archives remain in memory until selected for persistence." });
        }
      } catch (err) {
        const failure = toFailure(err);
        registry.releaseArchive(archiveId, []);
        lastFailure = failure;
        set((s) => ({
          stages: s.stages.map((st) => (st.status === "active" ? { ...st, status: "failed" } : st)),
          archives: [
            ...s.archives,
            {
              id: `failed-${archiveId}-${i}`,
              fileName: file.name,
              fileSize: file.size,
              sha256: integrity.sha256,
              status: failure.code === "cancelled" ? "cancelled" : "failed",
              failure,
              conversationIds: [],
              entryIds: [],
              report: failure.code === "cancelled" ? undefined : buildFailureReport(file, integrity, failure),
            },
          ],
        }));
      }
    }

    await get().loadPersisted();
    const state = get();
    const total = state.conversations.length;
    const duplicates = state.archives.filter((a) => a.status === "duplicate").length;
    if (duplicates > 0) {
      set({ toast: { text: `${duplicates} archive${duplicates === 1 ? " was" : "s were"} skipped because identical content (same SHA-256) is already imported.`, tone: "warn" } });
    }
    if (total === 0) {
      // Nothing usable: single-file imports keep the existing failure card with Retry.
      set({ importing: false, batch: null, failure: lastFailure ?? { code: "unknown", title: "Nothing was imported", message: "No archive produced a conversation." } });
      return;
    }
    const preferredArchive = options?.preferredArchiveId
      ? state.archives.find((archive) => archive.id === options.preferredArchiveId && archive.status === "imported")
      : undefined;
    const preferredConversation = options?.preferredConversationId && state.conversations.some((doc) => doc.id === options.preferredConversationId)
      ? options.preferredConversationId
      : preferredArchive?.conversationIds[0] ?? null;
    if (preferredArchive) {
      set({
        activeArchiveId: preferredArchive.id,
        activeConversationId: preferredConversation,
        fileName: preferredArchive.fileName,
        file: state.fileByArchive[preferredArchive.id] ?? null,
        inventory: state.inventoriesByArchive[preferredArchive.id] ?? null,
        timings: state.timingsByArchive[preferredArchive.id] ?? null,
      });
      if (get().storageMode === "indexeddb") {
        const preferredFile = get().fileByArchive[preferredArchive.id];
        if (preferredFile) {
          const saved = await saveArchive(preferredFile, preferredArchive.id);
          set({ persistedArchiveId: saved.ok ? preferredArchive.id : get().persistedArchiveId, storageNote: saved.ok ? "Selected archive stored locally in IndexedDB. Other archives remain in memory." : `Local storage failed: ${saved.error ?? "unknown error"}` });
        }
      }
    }
    const selectedArchiveId = get().activeArchiveId;
    if (selectedArchiveId) {
      const selectedArchive = get().archives.find((archive) => archive.id === selectedArchiveId);
      const selectedFile = get().fileByArchive[selectedArchiveId];
      if (selectedArchive && selectedFile) set({ fileName: selectedArchive.fileName, file: selectedFile });
    }
    set({
      importing: false,
      batch: null,
      failure: null,
      screen: total > 1 || state.archives.length > 1 ? "library" : "conversation",
    });
  },

  removeArchive: async (archiveId) => {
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
    const archives = state.archives.filter((archive) => archive.id !== archiveId);
    const files = state.files.filter((file) => state.fileByArchive[archiveId] !== file);
    const fileByArchive = { ...state.fileByArchive };
    delete fileByArchive[archiveId];
    const inventoriesByArchive = { ...state.inventoriesByArchive };
    delete inventoriesByArchive[archiveId];
    const timingsByArchive = { ...state.timingsByArchive };
    delete timingsByArchive[archiveId];
    const marks = { ...state.marks };
    for (const id of gone) delete marks[id];
    const overrides = Object.fromEntries(Object.entries(state.overrides).filter(([key]) => !key.startsWith(`${archiveId}::`)));
    const nextArchiveId = state.activeArchiveId === archiveId
      ? archives.find((archive) => archive.status === "imported")?.id ?? null
      : state.activeArchiveId;
    const selectedInventory = nextArchiveId ? inventoriesByArchive[nextArchiveId] ?? null : null;
    const selectedTimings = nextArchiveId ? timingsByArchive[nextArchiveId] ?? null : null;
    const importedArchives = archives.filter((archive) => archive.status === "imported");
    set({
      marks,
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
      fileName: nextArchiveId ? archives.find((archive) => archive.id === nextArchiveId)?.fileName ?? "" : "",
      file: nextArchiveId ? fileByArchive[nextArchiveId] ?? null : null,
      persistedArchiveId: state.persistedArchiveId,
      inventory: selectedInventory,
      timings: selectedTimings,
      aggregateTotals: aggregateArchiveTotals(importedArchives.map((archive) => inventoriesByArchive[archive.id]).filter((value): value is ArchiveInventory => Boolean(value)), conversations.length),
      unmatchedMedia: state.unmatchedMedia.filter((entry) => entry.archiveId !== archiveId),
      activeConversationId: state.activeConversationId && gone.has(state.activeConversationId) ? conversations[0]?.id ?? null : state.activeConversationId,
      screen: state.screen === "conversation" && state.activeConversationId && gone.has(state.activeConversationId) ? "library" : state.screen,
      toast: { text: `Removed ${record.fileName} from this session.`, tone: "ok" },
    });
    if (importedArchives.length === 0) {
      await get().clearSession({ alsoClearStorage: state.storageMode === "indexeddb" });
      return;
    }
    if (state.storageMode !== "indexeddb") return;
    // Keep any failed archive deletion visible even if writing marks fails too.
    const [result, marksSaved] = await Promise.all([removeStoredArchive(archiveId), saveState("marks", marks)]);
    if (get().storageMode !== "indexeddb") return;
    const marksError = marksSaved ? "" : "Reader marks could not be saved to browser storage.";
    if (!result.ok) {
      const message = `Could not remove the stored archive: ${result.error ?? "unknown error"}`;
      set({ storageNote: [message, marksError].filter(Boolean).join(" "), toast: { text: message, tone: "danger" } });
    } else if (result.removed && get().persistedArchiveId === archiveId) {
      set({ persistedArchiveId: null, storageNote: marksError || "The removed archive was also deleted from IndexedDB. Remaining archives are in memory." });
    } else if (marksError) {
      setStorageFailure(get, marksError);
    }
  },

  reparse: async () => {
    const state = get();
    const activeArchiveId = state.activeArchiveId;
    const activeConversationId = state.activeConversationId;
    const imported = state.archives.filter((archive) => archive.status === "imported");
    const items = imported
      .map((archive) => ({ archiveId: archive.id, file: state.fileByArchive[archive.id] }))
      .filter((item): item is { archiveId: string; file: File } => Boolean(item.file));
    if (items.length === 0) {
      set({ toast: { text: "The original archive is no longer available. Import it again.", tone: "warn" } });
      return;
    }
    await get().importFiles(items.map((item) => item.file), {
      archiveIds: items.map((item) => item.archiveId),
      preferredArchiveId: activeArchiveId ?? undefined,
      preferredConversationId: activeConversationId ?? undefined,
      preserveOverrides: true,
    });
  },

  restoreStored: async () => {
    let stored: Awaited<ReturnType<typeof loadArchive>>;
    try {
      stored = await loadArchive();
    } catch (err) {
      set({ toast: { text: `The stored archive could not be read: ${err instanceof Error ? err.message : String(err)}`, tone: "danger" } });
      return false;
    }
    if (!stored) return false;
    set({ storageMode: "indexeddb", storageAvailable: true });
    await get().importFiles([stored.file], { archiveId: stored.archiveId });
    set({ persistedArchiveId: stored.archiveId });
    return true;
  },

  deleteStoredArchive: async () => {
    let stored: Awaited<ReturnType<typeof loadArchive>>;
    try {
      stored = await loadArchive();
    } catch (err) {
      set({ storageNote: `Could not check the stored archive: ${err instanceof Error ? err.message : String(err)}`, toast: { text: "Stored archive status could not be checked.", tone: "danger" } });
      return;
    }
    if (!stored) {
      set({ persistedArchiveId: null, storageNote: "No persisted archive is stored in this browser." });
      return;
    }
    const result = await removeStoredArchive(stored.archiveId);
    if (!result.ok) {
      set({ storageNote: `Could not delete the stored archive: ${result.error ?? "unknown error"}`, toast: { text: "Stored archive deletion failed.", tone: "danger" } });
      return;
    }
    set({ persistedArchiveId: null, storageNote: "Stored archive deleted from this browser. Reader marks remain stored if persistence stays enabled.", toast: { text: "Stored archive deleted.", tone: "ok" } });
  },

  clearSession: async (options) => {
    const shouldClearStorage = options?.alsoClearStorage ?? get().storageMode === "indexeddb";
    if (shouldClearStorage) {
      try {
        await clearStored();
      } catch (err) {
        set({ toast: { text: `Local data could not be deleted: ${err instanceof Error ? err.message : String(err)}`, tone: "danger" }, storageNote: "Local data deletion failed. The current session was kept." });
        return;
      }
    }
    let preferenceRetained = true;
    if (shouldClearStorage && get().storageMode === "indexeddb") {
      preferenceRetained = await saveState("storage-mode", true);
    }
    registry.revokeAll();
    set({
      ...emptySession(),
      file: null,
      files: [],
      fileByArchive: {},
      persistedArchiveId: null,
      batch: null,
      importing: false,
      failure: null,
      stages: initialStages(),
      screen: "landing",
      activeConversationId: null,
      meId: undefined,
      overrides: {},
      marks: {},
      redactMessageIds: [],
      searchHistory: [],
      selectMode: false,
      selectedIds: [],
      viewerAttachmentId: null,
      focusMessageId: null,
      storageNote: shouldClearStorage
        ? get().storageMode === "indexeddb"
          ? preferenceRetained ? "Local archive and session data cleared. The persistence preference remains enabled." : "Session data was cleared, but the persistence preference could not be retained."
          : "Local data cleared from this browser."
        : null,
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
  return activeId ? indexes[activeId] ?? null : null;
}

export function formatPlatform(platform: Platform): string {
  return platform === "unknown" ? "Not determined" : platform === "ios" ? "iOS" : "Android";
}

export function formatDateOrder(order: DateOrder): string {
  return order === "unknown" ? "Not determined" : order;
}
