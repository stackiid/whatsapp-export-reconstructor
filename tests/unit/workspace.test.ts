import { describe, it, expect } from "vitest";
import { emptyMarks, toggleMark } from "../../src/core/marks";
import type { ChatDocument } from "../../src/core/types";
import { buildLibraryRows, filterRows, EMPTY_LIBRARY_FILTER } from "../../src/core/workspace";

const docs = ["East", "West", "South"].map((title, i) => ({
  id: title,
  title,
  kind: i === 1 ? "group" : "direct",
  participants: [{ displayName: "Noor" }],
  sourcePlatform: "android",
  importSummary: {
    sourceFileName: title + ".txt",
    messageCount: 4,
    attachmentsLinked: i === 2 ? 2 : 0,
    attachmentsMissing: 1,
  },
})) as unknown as ChatDocument[];
const source = [{ id: "one", fileName: "Private folder.zip", conversationIds: ["West"], health: "warnings" as const }];
const state = { East: { ...emptyMarks(), readingPosition: "m-1", lastOpenedAt: "2026-01-01" } };
describe("workspace filters", () => {
  it("distinguishes groups, linked files, and local reading progress", () => {
    const rows = buildLibraryRows(docs, source, state);
    expect(filterRows(rows, EMPTY_LIBRARY_FILTER)).toHaveLength(3);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, category: "Groups" })).toEqual([rows[1]]);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, category: "With media" })).toEqual([rows[2]]);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, category: "Marked" })).toEqual([]);
  });
  it.each(["pin", "bookmark", "favorite"] as const)("applies active %s marks, then clears them", (kind) => {
    const marked = toggleMark(state, "West", kind, "m-2");
    const filter = { ...EMPTY_LIBRARY_FILTER, category: "Marked" as const };
    expect(filterRows(buildLibraryRows(docs, source, marked), filter).map((r) => r.title)).toEqual(["West"]);
    expect(filterRows(buildLibraryRows(docs, source, toggleMark(marked, "West", kind, "m-2")), filter)).toEqual([]);
  });
  it("combines archive name, participant, health and category without searching private messages", () => {
    const rows = buildLibraryRows(docs, source, state);
    const filter = {
      ...EMPTY_LIBRARY_FILTER,
      category: "Groups" as const,
      text: " FOLDER.ZIP ",
      health: "warnings" as const,
    };
    expect(filterRows(rows, filter)).toEqual([rows[1]]);
    expect(filterRows(rows, { ...filter, text: "noor" })).toEqual([rows[1]]);
    expect(filterRows(rows, { ...filter, health: "healthy" })).toEqual([]);
    expect(filterRows(rows, { ...filter, text: "m-1" })).toEqual([]);
  });
});
