import { create } from "zustand";
import { registry } from "@/core/resources";
import { archiveIdFor, ImportCancelled, runImport, toFailure, STAGE_ORDER, STAGE_LABELS, type ImportContext, type PerSourceOverride } from "@/core/pipeline";
import { sha256OfBlob } from "@/core/integrity";
import { buildFailureReport, buildHealthReport, type ArchiveHealthReport } from "@/core/health";
import { clearStored, loadArchive, loadState, saveArchive, saveState, storageAvailable } from "@/core/storage";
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

const initialStages = (): StageState[] =>
  STAGE_ORDER.map((id) => ({ id, label: STAGE_LABELS[id], status: "pending", progress: null }));

interface SessionData {
  fileName: string;
  inventory: ArchiveInventory | null;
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
  storageNote: string | null;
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
  setOverride: (sourcePath: string, override: PerSourceOverride) => void;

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
  importFile: (file: File) => Promise<void>;
  importFiles: (files: File[], options?: { append?: boolean }) => Promise<void>;
  removeArchive: (archiveId: string) => void;
  reparse: () => Promise<void>;
  cancelImport: () => void;
  restoreStored: () => Promise<boolean>;
  clearSession: (options?: { alsoClearStorage?: boolean }) => Promise<void>;
}

let cancelRef = false;

function persistMarks(get: () => AppState): void {
  if (get().storageMode === "indexeddb") void saveState("marks", get().marks);
}

function persistHistory(get: () => AppState): void {
  if (get().storageMode !== "indexeddb") return;
  void saveState("remember-searches", get().rememberSearches);
  void saveState("search-history", get().searchHistory);
}

export const useApp = create<AppState>()((set, get) => ({
  ...emptySession(),
  screen: "landing",
  previousScreen: "landing",
  theme: "light",
  appearance: "faithful",
  storageMode: "memory",
  storageAvailable: false,
  storageNote: null,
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
    set({ storageMode: mode });
    if (mode === "indexeddb") {
      const available = await storageAvailable();
      set({ storageAvailable: available });
      if (!available) {
        set({ storageMode: "memory", storageNote: "This browser blocked IndexedDB, so memory-only mode stays on." });
        return;
      }
      await get().loadPersisted();
      persistMarks(get);
      persistHistory(get);
      const file = get().file;
      if (file) {
        const result = await saveArchive(file);
        set({ storageNote: result.ok ? "Archive stored locally in IndexedDB." : `Could not store the archive: ${result.error ?? "unknown error"}` });
      } else {
        set({ storageNote: "Local persistence is on. The next import will be stored in this browser." });
      }
    } else {
      await clearStored();
      set({ storageNote: "Memory-only mode. Stored archive deleted from this browser." });
    }
  },

  setLimits: (limits) => set((s) => ({ limits: { ...s.limits, ...limits } })),
  setMe: (id) => set({ meId: id }),
  setFilters: (filters) => set((s) => ({ filters: { ...s.filters, ...filters } })),

  setActiveConversation: (id) => {
    const state = get();
    const doc = state.conversations.find((c) => c.id === id);
    const opened = touchOpened(state.marks, id, new Date().toISOString());
    set({
      marks: opened,
      activeConversationId: id,
      focusMessageId: null,
      selectMode: false,
      selectedIds: [],
      filters: { ...EMPTY_FILTERS },
      meId: doc && doc.participants.length > 0 ? state.meId : undefined,
    });
  },

  setFocusMessage: (id) => set({ focusMessageId: id, flashMessageId: id }),
  setViewer: (attachmentId) => set({ viewerAttachmentId: attachmentId }),

  toggleSelectMode: () => set((s) => ({ selectMode: !s.selectMode, selectedIds: s.selectMode ? [] : s.selectedIds })),
  setSelection: (ids) => set({ selectedIds: [...new Set(ids)] }),
  toggleSelected: (id) =>
    set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id] })),
  clearSelection: () => set({ selectedIds: [] }),
  setToast: (toast) => set({ toast }),

  setOverride: (sourcePath, override) =>
    set((s) => ({ overrides: { ...s.overrides, [sourcePath]: { ...s.overrides[sourcePath], ...override } } })),

  cancelImport: () => {
    cancelRef = true;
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
    if (incoming.length === 0 || get().importing) return;
    cancelRef = false;
    const append = options?.append === true && get().archives.some((a) => a.status === "imported");
    if (!append) {
      registry.revokeAll();
      set({ ...emptySession(), files: [], activeConversationId: null, meId: undefined });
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
      const integrity = await sha256OfBlob(file);
      const archiveId = archiveIdFor(file, integrity.sha256);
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
            inventory: s.inventory ?? result.inventory,
            conversations,
            entriesById,
            unmatchedMedia: [...s.unmatchedMedia, ...result.unmatchedMedia],
            timings: s.timings ?? result.timings,
            importDiagnostics: [...s.importDiagnostics, ...result.diagnostics],
            indexes: { ...s.indexes, ...indexes },
            archives: [...s.archives, record],
            files: [...s.files, file],
            activeConversationId: s.activeConversationId ?? result.conversations[0]?.id ?? null,
          };
        });

        if (get().storageMode === "indexeddb" && incoming.length === 1 && get().archives.filter((a) => a.status === "imported").length === 1) {
          const saved = await saveArchive(file);
          set({ storageNote: saved.ok ? "Archive stored locally in IndexedDB." : `Local storage failed: ${saved.error ?? "unknown error"}` });
        } else if (get().storageMode === "indexeddb") {
          set({ storageNote: "IndexedDB persistence stores a single archive. This multi-archive session is memory-only." });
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
    set({
      importing: false,
      batch: null,
      failure: null,
      screen: total > 1 || state.archives.length > 1 ? "library" : "conversation",
    });
  },

  removeArchive: (archiveId) => {
    const state = get();
    const record = state.archives.find((a) => a.id === archiveId);
    if (!record) return;
    registry.releaseArchive(archiveId, record.entryIds);
    const gone = new Set(record.conversationIds);
    const entriesById = new Map(state.entriesById);
    for (const id of record.entryIds) entriesById.delete(id);
    const indexes = { ...state.indexes };
    for (const id of gone) delete indexes[id];
    const conversations = state.conversations.filter((c) => !gone.has(c.id));
    const archives = state.archives.filter((a) => a.id !== archiveId);
    const idx = state.files.findIndex((f) => f.name === record.fileName && f.size === record.fileSize);
    const files = idx >= 0 ? state.files.filter((_, n) => n !== idx) : state.files;
    if (!archives.some((a) => a.status === "imported")) {
      // The stored copy is the archive being removed, so it goes too; otherwise it would reappear on the next visit.
      void get().clearSession({ alsoClearStorage: state.storageMode === "indexeddb" });
      return;
    }
    const marks = { ...state.marks };
    for (const id of gone) delete marks[id];
    set({
      marks,
      conversations,
      entriesById,
      indexes,
      archives,
      files,
      unmatchedMedia: state.unmatchedMedia.filter((e) => e.archiveId !== archiveId),
      inventory: state.inventory?.archiveId === archiveId ? null : state.inventory,
      activeConversationId: state.activeConversationId && gone.has(state.activeConversationId) ? conversations[0]?.id ?? null : state.activeConversationId,
      screen: state.screen === "conversation" && state.activeConversationId && gone.has(state.activeConversationId) ? "library" : state.screen,
      toast: { text: `Removed ${record.fileName} from this session.`, tone: "ok" },
    });
    persistMarks(get);
  },

  reparse: async () => {
    const files = get().files;
    if (files.length === 0) {
      set({ toast: { text: "The original archive is no longer available. Import it again.", tone: "warn" } });
      return;
    }
    await get().importFiles(files);
  },

  restoreStored: async () => {
    const stored = await loadArchive();
    if (!stored) return false;
    await get().importFile(stored.file);
    return true;
  },

  clearSession: async (options) => {
    registry.revokeAll();
    if (options?.alsoClearStorage) await clearStored();
    set({
      ...emptySession(),
      file: null,
      files: [],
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
      storageNote: options?.alsoClearStorage ? "Local data cleared from this browser." : null,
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
