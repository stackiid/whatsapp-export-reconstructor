import { afterEach, expect, it } from "vitest";
import { useApp } from "@/store";
import {
  buildDayBuckets,
  countMatches,
  EMPTY_FILTERS,
  findOriginalRanges,
  makeSnippet,
  participantKey,
  searchWorkspace,
  PAGE_SIZE,
} from "@/core/search";
import { computeAnalytics } from "@/core/analytics";
import { byConversation, windowStart, WINDOW_SIZE } from "@/core/workspace";
import { normalizeForKey } from "@/core/decoding";
import { indexMarks } from "@/core/marks";

const state = useApp.getState;
const file = (name: string, text: string) => new File([text], name + ".txt", { type: "text/plain" });
const rows = (n: number) => Array.from({ length: n }, (_, i) => "13/05/2024, 11:03 - Noor: Route card " + (i + 1)).join("\n");
async function pair() {
  await state().importFiles([file("East", rows(600)), file("West", rows(601))]);
  expect(state().conversations).toHaveLength(2);
  return state().conversations;
}
afterEach(async () => {
  await state().clearSession({ alsoClearStorage: false });
});

it("counts every scoped result in source order, including repeated message ids and the last page", async () => {
  const docs = await pair();
  const filters = { ...EMPTY_FILTERS, query: '"route card"' };
  const result = await countMatches(docs, state().indexes, filters, new AbortController().signal, () => {});
  const expected = docs.flatMap((d) => d.messages.map((m) => [d.id, m.id]));
  expect(result?.hits.map((r) => [r.conversationId, r.messageId])).toEqual(expected);
  expect(result?.scanned).toBe(1201);
  const keys = result!.hits.map((r) => r.conversationId + "/" + r.messageId);
  expect(new Set(keys).size).toBe(1201);
  expect(searchWorkspace(docs, state().indexes, filters).hits).toHaveLength(1201);
  expect(searchWorkspace(docs, state().indexes, filters, 1201).truncated).toBe(false);
  const last = result!.hits.slice(24 * PAGE_SIZE);
  expect(last).toHaveLength(1);
  expect([...byConversation(last).keys()]).toEqual([docs[1].id]);
  state().setActiveConversation(docs[0].id);
  state().setSearchScope("all");
  state().setFilters(filters);
  state().updateSearch({ result });
  // Cross the seam between the last hit of East and the first hit of West.
  for (const [cursor, chat, row] of [[599, 0, 599], [600, 1, 0], [599, 0, 599], [600, 1, 0]]) {
    state().openMatch(cursor);
    expect(state().activeConversationId).toBe(docs[chat].id);
    expect(state().focusMessageId).toBe(docs[chat].messages[row].id);
    expect(state().searchView.page).toBe(chat === 0 ? 11 : 12);
    expect(state().filters.query).toBe(filters.query);
  }
  state().leaveSearch();
  expect(state().activeConversationId).toBe(docs[0].id);
  state().selectMatches(result!.hits);
  expect(state().choices[docs[0].id].selectedIds).toHaveLength(600);
  expect(state().choices[docs[1].id].selectedIds).toHaveLength(601);
  state().selectMatches(last);
  expect(state().choices[docs[0].id].selectedIds).toEqual([]);
  expect(state().choices[docs[1].id].selectedIds).toEqual([docs[1].messages[600].id]);
});

it("cancels mid-count without publishing an incomplete result set", async () => {
  const docs = await pair(),
    task = new AbortController();
  const visits: number[] = [];
  const cancelled = await countMatches(docs, state().indexes, EMPTY_FILTERS, task.signal, (n, scanned, first) => {
    visits.push(scanned);
    expect(n).toBe(PAGE_SIZE);
    expect(first.length).toBe(PAGE_SIZE);
    task.abort();
  });
  expect(visits).toEqual([PAGE_SIZE]);
  expect(cancelled).toBeNull();
});

it("checks phrase, participant, inclusive dates, type, filename and media status against independent line numbers", async () => {
  const input = [
    "13/05/2024, 10:10 - Noor: IMG-20240513-WA0001.jpg (file attached)\nGreen route",
    "14/05/2024, 10:10 - Noor: IMG-20240514-WA0001.jpg (file attached)\nGreen route",
    "14/05/2024, 10:11 - Sam: IMG-20240514-WA0002.jpg (file attached)\nGreen route",
    "14/05/2024, 10:12 - Noor: IMG-20240514-WA0003.jpg (file attached)\nGreen long route",
    "14/05/2024, 10:13 - Noor: IMG-20240514-WA9000.jpg (file attached)\nGreen route",
    "14/05/2024, 10:14 - Noor: Green route",
    "15/05/2024, 23:59 - Noor: IMG-20240515-WA0004.jpg (file attached)\nGréen route",
    "16/05/2024, 00:00 - Noor: IMG-20240516-WA0005.jpg (file attached)\nGreen route",
    "15/05/2024, 22:00 - Noor: IMG-20240515-WA0006.jpg (file attached)\nGreen route",
  ].join("\n");
  await state().importFiles([file("West", input)], { companions: [new File(["abc"], "IMG-20240515-WA0006.jpg")] });
  const [doc] = state().conversations;
  const filters = {
    ...EMPTY_FILTERS,
    query: '"green route"',
    filename: "wa00",
    dateFrom: Date.UTC(2024, 4, 14),
    dateTo: Date.UTC(2024, 4, 16) - 1,
    participantIds: [participantKey(doc.id, doc.participants[0].id)],
    types: ["image" as const],
    mediaState: "missing-media" as const,
  };
  const result = await countMatches([doc], state().indexes, filters, new AbortController().signal, () => {});
  expect(result?.hits.map((r) => r.sequence + 1)).toEqual([2, 7]);
  expect(searchWorkspace([doc], state().indexes, filters).hits.map((r) => r.sequence + 1)).toEqual([2, 7]);
});

it("isolates alignment, local choices, filters and statistics even with the same sender and record ids", async () => {
  const [a, b] = await pair();
  const id = a.messages[0].id;
  expect(id).toBe(b.messages[0].id);
  state().setActiveConversation(a.id);
  state().setMe(a.participants[0].id);
  state().setLocalLabel(a.participants[0].id, "Home");
  state().toggleSelected(id);
  state().toggleRedactMessage(id);
  state().setRedaction({ redactEmails: true });
  state().toggleMarkOn("bookmark", id);
  state().rememberAnchor(a.id, { messageId: id, offset: -17 });
  state().setActiveConversation(b.id);
  expect(state().meId).toBeUndefined();
  expect(state().localLabels).toEqual({});
  expect(state().redactMessageIds).toEqual([]);
  expect(state().redaction.redactEmails).toBe(false);
  expect(state().selectedIds).toEqual([]);
  expect(indexMarks(state().marks[b.id]).bookmark.has(id)).toBe(false);
  state().keepAllLeft();
  state().toggleRedactMessage(id);
  const filter = { ...EMPTY_FILTERS, participantIds: [participantKey(a.id, a.participants[0].id)] };
  expect(searchWorkspace([a, b], state().indexes, filter).hits).toHaveLength(600);
  expect(computeAnalytics([a, b]).participants.map((p) => p.messages)).toEqual([601, 600]);
  state().setActiveConversation(a.id);
  expect(state().meId).toBe(a.participants[0].id);
  expect(state().redaction.redactEmails).toBe(true);
  expect(state().selectedIds).toEqual([id]);
  expect(state().anchors[a.id].offset).toBe(-17);
  expect(a.messages[0].senderName).toBe("Noor");
  expect(state().localLabels[a.participants[0].id]).toBe("Home");
  await state().removeArchive(a.sourceArchiveId!);
  expect(state().redactMessageIds).toEqual([id]);
  expect(state().keepLeft).toBe(true);
  expect(state().anchors[a.id]).toBeUndefined();
  expect(state().choices[a.id]).toBeUndefined();
  expect(state().marks[a.id]).toBeUndefined();
});

it.each([
  ["Cafe\u0301", "cafe"],
  ["👩🏽‍💻", "💻"],
  ["🇵🇰", "🇵"],
  ["سفر", "سفر"],
  ["گھر", "گھر"],
  ["ﬁle", "file"],
])("highlights %s by whole graphemes", (word, term) => {
  const body = "\u200f" + word + "!";
  const [range] = findOriginalRanges(body, normalizeForKey(term));
  expect(body.slice(...range)).toBe(word);
  const sample = "👩🏽‍💻".repeat(50) + body + "👩🏽‍💻".repeat(50);
  const snippet = makeSnippet(sample, findOriginalRanges(sample, normalizeForKey(term)));
  expect(snippet.text).not.toMatch(/^[\uDC00-\uDFFF\u200d]|[\uD800-\uDBFF\u200d]$/);
});

it("indexes each day once even when the written clock goes backwards, retaining every break", async () => {
  await state().importFile(
    file(
      "Paths",
      [
        "13/05/2024, 10:12 - Noor: See https://example.invalid/path.",
        "14/05/2024, 08:00 - Noor: plan.pdf (file attached)",
        "13/05/2024, 10:05 - Noor: Back",
      ].join("\n"),
    ),
  );
  const [doc] = state().conversations,
    index = state().indexes[doc.id];
  expect(index.days.get("2024-05-13")).toEqual({ count: 2, firstSequence: 0 });
  expect(buildDayBuckets(doc.messages).map((d) => d.count)).toEqual([2, 1]);
  expect([...index.dayBreaks]).toEqual([0, 1, 2]);
  expect(index.attachments).toEqual([1]);
  expect(index.links).toEqual([{ sequence: 0, text: "https://example.invalid/path" }]);
  expect(index.participants.get(doc.participants[0].id)).toEqual([0, 1, 2]);
});

it("lists uncertain dates separately from the imported period and rebuilds the calendar after confirmation", async () => {
  await state().importFile(file("Paths", "03/04/2025, 10:10 - Noor: One\n03/04/2025, 10:12 - Noor: Two"));
  const [doc] = state().conversations;
  expect(state().indexes[doc.id].days.size).toBe(0);
  expect(computeAnalytics([doc]).overview.uncertainRecords).toBe(2);
  state().setOverride(doc.sourceArchiveId!, doc.importSummary.sourceFilePath, { dateOrder: "DD/MM/YYYY", partial: true });
  await state().reparse(doc.id);
  expect(state().indexes[doc.id].days.get("2025-04-03")).toEqual({ count: 2, firstSequence: 0 });
  expect(computeAnalytics(state().conversations).overview).toMatchObject({ uncertainRecords: 0, partialHistories: 1 });
});

it("bounds the requested window at either end and in the middle", () => {
  expect([0, 49999, 99999].map((n) => windowStart(100000, n))).toEqual([0, 49999 - WINDOW_SIZE / 2, 100000 - WINDOW_SIZE]);
  expect(windowStart(3, 2)).toBe(0);
});
