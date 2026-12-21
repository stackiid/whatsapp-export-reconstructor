/**
 * Phase 2 UI render and store-flow tests. Static markup only: effects, layout and
 * real clipboard/IndexedDB behavior are covered by the e2e spec and manual notes.
 */

import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { useApp } from "@/store";
import { LibraryView } from "@/screens/ImportFlow";
import Conversation from "@/screens/Conversation";
import SearchScreen from "@/screens/SearchScreen";
import ExportScreen from "@/screens/ExportScreen";
import AnalyticsScreen, { ActivityCalendar, AnalyticsReport, BarChart } from "@/screens/AnalyticsScreen";
import { StorageUsagePanel } from "@/screens/SettingsScreen";
import { computeAnalytics } from "@/core/analytics";
import { MAX_PINS } from "@/core/marks";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

async function zipOf(chatName: string, text: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(chatName, text);
  zip.file("IMG-20240512-WA0001.jpg", fakeJpeg());
  return zip.generateAsync({ type: "uint8array" });
}

const state = () => useApp.getState();

/**
 * zustand renders the store's INITIAL state during server rendering. To render the current
 * state in these tests, copy it into the initial-state object (same keys, same actions) first.
 */
function ssr(node: ReactElement): string {
  Object.assign(useApp.getInitialState(), useApp.getState());
  return renderToStaticMarkup(node);
}

async function seed() {
  await state().clearSession();
  await state().importFiles([asFile(await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE), "trip.zip"), asFile(await zipOf("WhatsApp Chat with Dana Reyes.txt", IOS_DIRECT_SAMPLE), "dana.zip")]);
}

describe("analytics components", () => {
  const sample = computeAnalytics([]);

  it("exposes every chart as a labelled image with a table alternative", () => {
    const html = renderToStaticMarkup(
      <BarChart
        title="Records by hour"
        rows={[
          { key: "09", count: 4 },
          { key: "10", count: 9 },
        ]}
      />,
    );
    expect(html).toContain('role="img"');
    expect(html).toContain("Records by hour. 2 values, highest 10 with 9 records");
    expect(html).toContain("Show values as a table");
    expect(html).toContain("<table");
    expect(html).toContain('<th scope="row"');
    expect(html).toContain("<caption");
  });

  it("states plainly when there is nothing to chart instead of drawing an empty chart", () => {
    const html = renderToStaticMarkup(<BarChart title="Empty" rows={[]} />);
    expect(html).toContain("No timestamped records to chart.");
    expect(html).not.toContain('role="img"');
  });

  it("renders the activity calendar with per-month labels and a full-day table", () => {
    const html = renderToStaticMarkup(
      <ActivityCalendar
        byDay={[
          { key: "2024-05-12", count: 3 },
          { key: "2024-05-13", count: 1 },
        ]}
      />,
    );
    expect(html).toContain("Daily activity calendar");
    expect(html).toContain("2024-05: 4 records on 2 active days");
    expect(html).toContain("Show every day as a table");
    expect(html).toContain("2024-05-12");
  });

  it("renders the report with caveats first and no interpretive claims", () => {
    const html = renderToStaticMarkup(<AnalyticsReport result={sample} showGroup />);
    expect(html).toContain("How to read these numbers");
    expect(html).toContain("not a complete communication history");
    expect(html).toContain("No sender names were present in the export.");
    expect(html).not.toMatch(/closest|best friend|toxic|sentiment score|personality/i);
  });
});

describe("Phase 2 screens with imported data", () => {
  it("library shows health, sort/filter controls, grouping and per-conversation facts", async () => {
    await seed();
    const html = ssr(<LibraryView />);
    expect(html).toContain("2 conversations from 2 archives");
    expect(html).toContain("Sort by");
    expect(html).toContain("Import date (newest first)");
    expect(html).toContain('aria-label="Sort by"');
    useApp.getState().setLibrarySort("message-count");
    expect(ssr(<LibraryView />)).toContain("Message count");
    useApp.getState().setLibrarySort("import-date");
    expect(html).toContain("Archive status");
    expect(html).toContain("Platform filter");
    expect(html).toContain("Group by archive");
    expect(html).toContain("Archive health:");
    expect(html).toContain("not opened yet");
    expect(html).toContain("trip.zip");
    expect(html).toContain("Search all conversations");
    expect(html).toContain("Analytics");
    expect(html).toContain("Showing 2 of 2 conversations");
  });

  it("library filter and sort preferences change what is listed", async () => {
    state().setLibraryFilter({ text: "dana" });
    let html = ssr(<LibraryView />);
    expect(html).toContain("Showing 1 of 2 conversations (filters active)");
    state().setLibraryFilter({ text: "zzzz" });
    html = ssr(<LibraryView />);
    expect(html).toContain("No conversation matches these filters");
    state().setLibraryFilter({ text: "", health: "problems" });
    html = ssr(<LibraryView />);
    expect(html).toContain("No conversation matches these filters");
    state().setLibraryFilter({ text: "", health: "all" });
    state().setLibrarySort("name");
    html = ssr(<LibraryView />);
    expect(html).toContain("Showing 2 of 2 conversations");
  });

  it("reader exposes message actions, marks, jump controls and the marked list", async () => {
    state().setActiveConversation(state().conversations[0].id);
    const first = state().conversations[0].messages.find((m) => !m.isSystemEvent)!;
    state().toggleMarkOn("pin", first.id);
    state().toggleMarkOn("favorite", first.id);
    const html = ssr(<Conversation />);
    expect(html).toContain('aria-label="Message actions"');
    expect(html).toContain('aria-label="Pinned message"');
    expect(html).toContain('aria-label="Favorite message"');
    expect(html).toContain("Jump");
    expect(html).not.toContain("Latest");
    expect(html).toContain("Saved");
    expect(html).toContain('class="saved-count"');
    expect(html).toContain('aria-label="Open analytics"');
  });

  it("search offers workspace scope when several conversations are loaded", () => {
    state().setSearchScope("all");
    const html = ssr(<SearchScreen />);
    expect(html).toContain("Search scope");
    expect(html).toContain("All 2 conversations");
    expect(html).toContain("Nothing is sent anywhere");
  });

  it("export screen offers CSV, custom title/header, categories and an export summary", () => {
    const html = ssr(<ExportScreen />);
    expect(html).toContain(">CSV<");
    expect(html).toContain("Custom title");
    expect(html).toContain("Report header (plain text)");
    expect(html).toContain("Media categories");
    expect(html).toContain("Selection: all imported records");
    expect(html).toContain("does not certify");
  });

  it("analytics screen renders for the active conversation with scope control", () => {
    const html = ssr(<AnalyticsScreen />);
    expect(html).toContain("Analytics");
    expect(html).toContain("This conversation");
    expect(html).toContain("Records by month (timeline)");
    expect(html).toContain("Records by weekday (Monday first)");
    expect(html).toContain("Daily activity calendar");
  });

  it("storage panel renders a status line before the estimate resolves", () => {
    const html = ssr(<StorageUsagePanel />);
    expect(html).toContain('data-testid="storage-usage"');
    expect(html).toContain("Checking browser storage usage");
  });
});

describe("Phase 2 store flows", () => {
  it("records last opened when a conversation is opened", () => {
    const id = state().conversations[1].id;
    expect(state().marks[id]?.lastOpenedAt).toBeUndefined();
    state().setActiveConversation(id);
    expect(typeof state().marks[id]?.lastOpenedAt).toBe("string");
    const html = ssr(<LibraryView />);
    expect(html).toContain("last opened");
  });

  it("ignores reading position in memory-only mode (explicit opt-in is required)", () => {
    expect(state().storageMode).toBe("memory");
    const doc = state().conversations[0];
    state().setActiveConversation(doc.id);
    state().setReadingPosition(doc.messages[3].id);
    expect(state().marks[doc.id]?.readingPosition).toBeUndefined();
  });

  it("caps pins with a visible warning and leaves existing pins intact", () => {
    const doc = state().conversations[0];
    state().setActiveConversation(doc.id);
    const before = state().marks[doc.id].pins.length;
    // Fill to the cap using synthetic ids that match the id format.
    const filled = { ...state().marks, [doc.id]: { ...state().marks[doc.id], pins: Array.from({ length: MAX_PINS }, (_, i) => `m-fill-${i}`) } };
    useApp.setState({ marks: filled });
    state().toggleMarkOn("pin", doc.messages[0].id);
    expect(state().marks[doc.id].pins).toHaveLength(MAX_PINS);
    expect(state().toast?.text).toMatch(/Pin limit reached/);
    expect(before).toBeGreaterThanOrEqual(0);
  });

  it("search history is recorded only after it is switched on, deduplicated, and clearable", () => {
    state().recordSearch("hello world");
    expect(state().searchHistory).toEqual([]);
    state().setRememberSearches(true);
    state().recordSearch("hello world");
    state().recordSearch("Hello   World");
    state().recordSearch("second query");
    expect(state().searchHistory).toEqual(["second query", "Hello World"]);
    state().clearSearchHistory();
    expect(state().searchHistory).toEqual([]);
    state().recordSearch("again");
    state().setRememberSearches(false);
    expect(state().searchHistory).toEqual([]);
  });

  it("export selection from search results and removal of an archive prune related state", () => {
    const doc = state().conversations[0];
    state().setSelection([doc.messages[0].id, doc.messages[0].id, doc.messages[1].id]);
    expect(state().selectedIds).toEqual([doc.messages[0].id, doc.messages[1].id]);

    const archive = state().archives.find((a) => a.conversationIds.includes(doc.id))!;
    state().removeArchive(archive.id);
    expect(state().marks[doc.id]).toBeUndefined();
    expect(state().conversations.some((c) => c.id === doc.id)).toBe(false);
    expect(state().archives.some((a) => a.id === archive.id)).toBe(false);
  });

  it("clearing the session also clears marks and history", async () => {
    await state().clearSession();
    expect(state().marks).toEqual({});
    expect(state().searchHistory).toEqual([]);
    expect(state().conversations).toHaveLength(0);
  });
});
