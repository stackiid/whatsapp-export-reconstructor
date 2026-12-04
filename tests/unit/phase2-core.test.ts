import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg, fakeOggOpus, fakePdf } from "../fixtures/samples";
import { buildChatDocument, parseConversation } from "@/core/parser";
import { buildIndex, EMPTY_FILTERS, findOriginalRanges, foldWithMap, makeSnippet, searchIndex, searchWorkspace, type SearchFilters } from "@/core/search";
import { normalizeForKey } from "@/core/decoding";
import { addHistory, MAX_HISTORY, sanitizeHistory } from "@/core/searchHistory";
import { hasMark, MAX_PINS, messageReference, parseMessageReference, pruneMarks, sanitizeMarks, setReadingPosition, toggleMark, touchOpened } from "@/core/marks";
import { buildLibraryRows, EMPTY_LIBRARY_FILTER, filterRows, sortRows, type LibraryArchiveInfo } from "@/core/workspace";
import { analyticsToText, computeAnalytics } from "@/core/analytics";
import { csvField, CSV_COLUMNS, toCsv } from "@/core/export/csv";
import { DEFAULT_EXPORT_OPTIONS, categoryAllowed, exportFeasibility, exportHeader, exportTitle, mediaAllowed, RASTER_MESSAGE_LIMIT, type ExportOptions } from "@/core/export/options";
import { buildExportSummary, describeSelection, selectMessages, toJson, toTxt } from "@/core/export/serialize";
import { buildZipBundle } from "@/core/export/raster";
import { runImport } from "@/core/pipeline";
import { registry } from "@/core/resources";
import type { ChatDocument, Platform } from "@/core/types";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

function makeDoc(text: string, name: string, platform?: Platform): ChatDocument {
  const parsed = parseConversation(text, { sourcePath: name, sourceFileName: name, mediaPresent: true, encoding: "utf-8", platform: platform ?? "auto", dateOrder: "auto" });
  return buildChatDocument(parsed, {
    sourceFileName: name, sourcePath: name, sourceFilePath: name, parseDurationMs: 0, skippedLines: 0, unreferencedMediaCount: 0,
    attachmentsMatched: 0, attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
  } as Parameters<typeof buildChatDocument>[1]) as ChatDocument;
}

const withFilters = (f: Partial<SearchFilters>): SearchFilters => ({ ...EMPTY_FILTERS, ...f });

/* ------------------------------------------------------------------ search */

describe("search highlight offsets", () => {
  it("fold map matches normalizeForKey and maps back to the original text", () => {
    for (const sample of ["Hello", "\u200eIMG résumé", "ﬁle ﬂow", "Ünïcödé", "😀 emoji naïve", "İstanbul"]) {
      expect(foldWithMap(sample).folded).toBe(normalizeForKey(sample));
    }
  });

  it("highlights the right characters when folding removes or expands characters", () => {
    const text = "\u200e\u200eSee my résumé and ﬁle 😀 Wörld";
    const slice = (needle: string) => {
      const [r] = findOriginalRanges(text, needle);
      return text.slice(r[0], r[1]);
    };
    expect(slice("resume")).toBe("résumé");
    expect(slice("file")).toBe("ﬁle");
    expect(slice("world")).toBe("Wörld");
    expect(findOriginalRanges(text, "zzz")).toHaveLength(0);
    expect(findOriginalRanges("aaa", "a")).toHaveLength(3);
  });

  it("searchIndex returns ranges that index the original body", () => {
    const doc = makeDoc("[12/05/2024, 09:41:22] Bob: \u200eHello Wörld, wörld again", "x _chat.txt");
    const index = buildIndex(doc.messages);
    const { hits } = searchIndex(index, doc.messages, withFilters({ query: "world" }));
    expect(hits).toHaveLength(1);
    const body = doc.messages[0].body;
    expect(hits[0].ranges.map(([s, e]) => body.slice(s, e))).toEqual(["Wörld", "wörld"]);
  });
});

describe("search semantics and filters", () => {
  const doc = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const index = buildIndex(doc.messages);
  const run = (f: Partial<SearchFilters>) => searchIndex(index, doc.messages, withFilters(f));

  it("is case-insensitive and supports quoted phrases and AND terms", () => {
    expect(run({ query: "MORNING" }).hits.length).toBe(1);
    expect(run({ query: '"meet at"' }).hits.length).toBe(1);
    expect(run({ query: '"at meet"' }).hits.length).toBe(0);
    expect(run({ query: "meet tomorrow" }).hits.length).toBe(1);
    expect(run({ query: "meet banana" }).hits.length).toBe(0);
  });

  it("filters by participant, type, date range and system events consistently", () => {
    const bob = doc.participants.find((p) => p.displayName === "Bob")!;
    const bobHits = run({ participantIds: [bob.id] }).hits;
    expect(bobHits.length).toBeGreaterThan(0);
    expect(bobHits.every((h) => doc.messages[h.sequence].senderId === bob.id)).toBe(true);

    const stickers = run({ types: ["sticker"] }).hits;
    expect(stickers.every((h) => doc.messages[h.sequence].type === "sticker")).toBe(true);

    const day13 = Date.UTC(2024, 4, 13);
    const after = run({ dateFrom: day13 }).hits;
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((h) => (doc.messages[h.sequence].timestampMs ?? 0) >= day13)).toBe(true);
    const before = run({ dateTo: day13 - 1 }).hits;
    expect(before.length + after.length).toBe(doc.messages.length);

    const withoutSystem = run({ includeSystemEvents: false }).hits;
    expect(withoutSystem.every((h) => !doc.messages[h.sequence].isSystemEvent)).toBe(true);
    expect(withoutSystem.length).toBeLessThan(doc.messages.length);
  });

  it("filters by attachment state", () => {
    const missing = run({ mediaState: "missing-media" }).hits;
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.every((h) => doc.messages[h.sequence].attachments.some((a) => a.status === "missing"))).toBe(true);
    // Not associated with an archive in this fixture, so nothing is matched/ambiguous/unsupported.
    expect(run({ mediaState: "with-media" }).hits).toHaveLength(0);
    expect(run({ mediaState: "ambiguous-media" }).hits).toHaveLength(0);
    expect(run({ mediaState: "unsupported-media" }).hits).toHaveLength(0);
  });

  it("highlights filename matches per attachment", () => {
    const hit = run({ query: "wa0004" }).hits[0];
    const msg = doc.messages[hit.sequence];
    expect(msg.attachments.length).toBe(1);
    const name = msg.attachments[0].filename!;
    const [s, e] = hit.filenameRanges[0][0];
    expect(name.slice(s, e).toLowerCase()).toBe("wa0004");
  });
});

describe("workspace search", () => {
  const a = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const b = makeDoc(IOS_DIRECT_SAMPLE.replace("Ok thanks", "Ok, meet tomorrow then"), "WhatsApp Chat with Dana Reyes.txt");
  const indexes = { [a.id]: buildIndex(a.messages), [b.id]: buildIndex(b.messages) };

  it("searches every conversation, labels hits and counts per conversation", () => {
    const result = searchWorkspace([a, b], indexes, withFilters({ query: "tomorrow" }));
    expect(result.hits.map((h) => h.conversationId).sort()).toEqual([a.id, b.id].sort());
    expect(result.perConversation[a.id]).toBe(1);
    expect(result.perConversation[b.id]).toBe(1);
    expect(result.hits.find((h) => h.conversationId === b.id)!.conversationTitle).toBe(b.title);
    expect(result.truncated).toBe(false);
  });

  it("applies one limit across conversations and reports truncation", () => {
    const result = searchWorkspace([a, b], indexes, withFilters({ includeSystemEvents: true, types: [] }), 5);
    expect(result.hits).toHaveLength(5);
    expect(result.truncated).toBe(true);
  });

  it("returns the same hits as per-conversation search for one document", () => {
    const filters = withFilters({ query: "meet" });
    const single = searchIndex(indexes[a.id], a.messages, filters);
    const ws = searchWorkspace([a], indexes, filters);
    expect(ws.hits.map((h) => h.messageId)).toEqual(single.hits.map((h) => h.messageId));
  });
});

describe("snippets and history", () => {
  it("returns short bodies whole and keeps offsets one-for-one when flattening newlines", () => {
    const s = makeSnippet("one\ntwo", [[4, 7]]);
    expect(s.text).toBe("one two");
    expect(s.text.slice(s.ranges[0][0], s.ranges[0][1])).toBe("two");
    expect(s.leadingEllipsis).toBe(false);
  });

  it("windows long bodies around the first match and rebases ranges", () => {
    const body = `${"x".repeat(300)}NEEDLE${"y".repeat(300)}`;
    const s = makeSnippet(body, [[300, 306]]);
    expect(s.text.length <= 160).toBe(true);
    expect(s.text.slice(s.ranges[0][0], s.ranges[0][1])).toBe("NEEDLE");
    expect(s.leadingEllipsis && s.trailingEllipsis).toBe(true);
  });

  it("never splits a surrogate pair at the window edges", () => {
    const body = `${"😀".repeat(200)}NEEDLE${"😀".repeat(200)}`;
    const [r] = findOriginalRanges(body, "needle");
    const s = makeSnippet(body, [r], 5, 21);
    expect(/[\ud800-\udbff]$/.test(s.text)).toBe(false);
    expect(/^[\udc00-\udfff]/.test(s.text)).toBe(false);
  });

  it("keeps a bounded, de-duplicated, case-insensitive history and sanitizes stored values", () => {
    let h: string[] = [];
    h = addHistory(h, "Hello");
    h = addHistory(h, "hello");
    expect(h).toEqual(["hello"]);
    expect(addHistory(h, "a")).toEqual(h);
    for (let i = 0; i < 40; i += 1) h = addHistory(h, `query ${i}`);
    expect(h).toHaveLength(MAX_HISTORY);
    expect(sanitizeHistory([1, "ok!", "x", { a: 1 }, "fine"])).toEqual(["ok!", "fine"]);
    expect(sanitizeHistory("nope")).toEqual([]);
  });
});

/* ------------------------------------------------------------------- marks */

describe("reader marks", () => {
  it("toggles bookmarks, favorites and pins independently without mutating state", () => {
    const s0 = {};
    const s1 = toggleMark(s0, "c-1", "bookmark", "m-1");
    const s2 = toggleMark(s1, "c-1", "pin", "m-1");
    expect(s0).toEqual({});
    expect(hasMark(s2, "c-1", "bookmark", "m-1")).toBe(true);
    expect(hasMark(s2, "c-1", "favorite", "m-1")).toBe(false);
    const s3 = toggleMark(s2, "c-1", "bookmark", "m-1");
    expect(hasMark(s3, "c-1", "bookmark", "m-1")).toBe(false);
    expect(hasMark(s3, "c-1", "pin", "m-1")).toBe(true);
  });

  it("caps pins and returns the same state object when the cap blocks a new pin", () => {
    let s = {};
    for (let i = 0; i < MAX_PINS; i += 1) s = toggleMark(s, "c-1", "pin", `m-${i}`);
    expect(toggleMark(s, "c-1", "pin", "m-extra")).toBe(s);
    expect(hasMark(toggleMark(s, "c-1", "pin", "m-0"), "c-1", "pin", "m-0")).toBe(false);
  });

  it("records reading position and last opened, and prunes marks for removed content", () => {
    let s = toggleMark({}, "c-1", "favorite", "m-1");
    s = toggleMark(s, "c-2", "favorite", "m-9");
    s = setReadingPosition(s, "c-1", "m-1");
    s = touchOpened(s, "c-1", "2026-01-01T00:00:00.000Z");
    const pruned = pruneMarks(s, new Map([["c-1", new Set(["m-1"])]]));
    expect(Object.keys(pruned)).toEqual(["c-1"]);
    expect(pruned["c-1"].readingPosition).toBe("m-1");
    expect(pruned["c-1"].lastOpenedAt).toBe("2026-01-01T00:00:00.000Z");
    const gone = pruneMarks(s, new Map([["c-1", new Set<string>()]]));
    expect(gone["c-1"].favorites).toEqual([]);
    expect(gone["c-1"].readingPosition).toBeUndefined();
  });

  it("builds and parses local references and rejects anything else", () => {
    const ref = messageReference("c-abc123", "m-0-xyz");
    expect(ref.startsWith("wxr-local:")).toBe(true);
    expect(parseMessageReference(ref)).toEqual({ conversationId: "c-abc123", messageId: "m-0-xyz" });
    for (const bad of ["", "https://example.com", "wxr-local:c-1", "wxr-local:c-1/m-1/extra", "wxr-local:x-1/m-1", "wxr-local:c-1/<script>"]) {
      expect(parseMessageReference(bad)).toBe(null);
    }
  });

  it("sanitizes stored marks and drops malformed entries", () => {
    const clean = sanitizeMarks({
      "c-ok": { bookmarks: ["m-1", 5, "bad id", "m-2"], favorites: "no", pins: ["m-3"], readingPosition: "m-1", lastOpenedAt: "2026-02-03T00:00:00Z" },
      "bad key": { bookmarks: ["m-1"] },
      "c-junk": 7,
    });
    expect(Object.keys(clean)).toEqual(["c-ok"]);
    expect(clean["c-ok"].bookmarks).toEqual(["m-1", "m-2"]);
    expect(clean["c-ok"].favorites).toEqual([]);
    expect(sanitizeMarks(null)).toEqual({});
    expect(sanitizeMarks({ "c-x": { lastOpenedAt: "not a date", readingPosition: "../x" } })["c-x"].lastOpenedAt).toBeUndefined();
  });
});

/* --------------------------------------------------------------- library */

describe("library rows, sorting and filtering", () => {
  const a = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const b = makeDoc(IOS_DIRECT_SAMPLE, "WhatsApp Chat with Dana Reyes.txt");
  const c = makeDoc(ANDROID_GROUP_SAMPLE.split("\n").slice(0, 3).join("\n"), "Small _chat.txt");
  const archives: LibraryArchiveInfo[] = [
    { id: "a-1", fileName: "one.zip", importedAt: "2026-03-01T10:00:00Z", health: "healthy", conversationIds: [a.id, c.id] },
    { id: "a-2", fileName: "two.zip", importedAt: "2026-03-02T10:00:00Z", health: "warnings", conversationIds: [b.id] },
  ];
  const rows = buildLibraryRows([a, b, c], archives, { [a.id]: { bookmarks: [], favorites: [], pins: [], lastOpenedAt: "2026-04-01T00:00:00Z" } });

  it("builds rows with archive, health, counts and last opened", () => {
    const ra = rows.find((r) => r.conversationId === a.id)!;
    expect(ra.archiveName).toBe("one.zip");
    expect(ra.health).toBe("healthy");
    expect(ra.messageCount).toBe(a.importSummary.messageCount);
    expect(ra.lastOpenedAt).toBe("2026-04-01T00:00:00Z");
    expect(rows.find((r) => r.conversationId === b.id)!.health).toBe("warnings");
  });

  it("sorts deterministically by each key without mutating the input", () => {
    const before = rows.map((r) => r.conversationId);
    expect(sortRows(rows, "message-count")[0].conversationId).toBe(a.id);
    expect(sortRows(rows, "import-date")[0].conversationId).toBe(b.id);
    expect(sortRows(rows, "platform").map((r) => r.platform)).toEqual([...rows.map((r) => r.platform)].sort());
    expect(sortRows(rows, "name").map((r) => r.title)).toEqual([...rows.map((r) => r.title)].sort(new Intl.Collator(undefined, { sensitivity: "base", numeric: true }).compare));
    expect(rows.map((r) => r.conversationId)).toEqual(before);
    expect(sortRows(rows, "name").map((r) => r.conversationId)).toEqual(sortRows([...rows].reverse(), "name").map((r) => r.conversationId));
  });

  it("filters by platform, health and text", () => {
    expect(filterRows(rows, EMPTY_LIBRARY_FILTER)).toHaveLength(3);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, health: "warnings" }).map((r) => r.conversationId)).toEqual([b.id]);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, text: "two.zip" })).toHaveLength(1);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, text: "  DANA " }).map((r) => r.conversationId)).toEqual([b.id]);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, platform: "ios" }).every((r) => r.platform === "ios")).toBe(true);
    expect(filterRows(rows, { ...EMPTY_LIBRARY_FILTER, text: "nomatch" })).toHaveLength(0);
  });
});

/* -------------------------------------------------------------- analytics */

describe("analytics", () => {
  const doc = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");

  it("is deterministic and internally consistent", () => {
    const one = computeAnalytics([doc]);
    const two = computeAnalytics([doc]);
    expect(JSON.stringify(one)).toBe(JSON.stringify(two));
    expect(one.overview.totalRecords).toBe(doc.messages.length);
    expect(one.overview.messageRecords + one.overview.systemEvents).toBe(one.overview.totalRecords);
    expect(one.time.byDay.reduce((n, r) => n + r.count, 0)).toBe(one.overview.datedRecords);
    expect(one.time.byMonth.reduce((n, r) => n + r.count, 0)).toBe(one.overview.datedRecords);
    expect(one.time.byWeekday).toHaveLength(7);
    expect(one.time.byHour).toHaveLength(24);
    expect(one.time.byWeekday.reduce((n, r) => n + r.count, 0)).toBe(one.overview.datedRecords);
    expect(one.time.byHour.reduce((n, r) => n + r.count, 0)).toBe(one.overview.datedRecords);
    expect(one.overview.typeDistribution.reduce((n, r) => n + r.count, 0)).toBe(one.overview.totalRecords);
    expect(one.participants.reduce((n, p) => n + p.share, 0)).toBeGreaterThan(0.999);
  });

  it("buckets by the written clock and Monday-first weekdays", () => {
    const a = computeAnalytics([doc]);
    // 2024-05-12 is a Sunday, 2024-05-13 a Monday.
    expect(a.time.byWeekday[6].key).toBe("Sunday");
    expect(a.time.byWeekday[0].key).toBe("Monday");
    expect(a.time.byWeekday[6].count).toBe(a.time.byDay.find((d) => d.key === "2024-05-12")!.count);
    expect(a.time.byWeekday[0].count).toBe(a.time.byDay.find((d) => d.key === "2024-05-13")!.count);
    expect(a.time.byHour.find((h) => h.key === "09")!.count).toBeGreaterThan(0);
    expect(a.time.byHour.find((h) => h.key === "21")!.count).toBeGreaterThan(0);
    expect(a.overview.firstObserved!.startsWith("2024-05-12")).toBe(true);
    expect(a.overview.lastObserved!.startsWith("2024-05-13")).toBe(true);
    expect(a.time.busiest.day!.key).toBe(a.time.byDay.reduce((best, r) => (r.count > best.count ? r : best)).key);
  });

  it("reports media by category and status, with known bytes only for sized matched files", () => {
    const withSizes = structuredClone(doc);
    const matched = withSizes.messages.flatMap((m) => m.attachments).filter((a) => a.category === "image");
    matched[0].status = "matched";
    matched[0].size = 1000;
    const a = computeAnalytics([withSizes]);
    const image = a.media.byCategory.find((r) => r.category === "image")!;
    expect(image.matched).toBe(1);
    expect(a.media.knownBytes).toBe(1000);
    expect(a.media.knownBytesFileCount).toBe(1);
    expect(a.media.totalMissing).toBeGreaterThan(0);
    expect(a.caveats.join(" ")).toMatch(/missing from the archive/);
  });

  it("explains undated records, ambiguous dates and the partial-history limit", () => {
    const ambiguous = makeDoc("[01/02/2024, 10:00:00] A: x\n[02/02/2024, 10:00:00] B: y", "amb _chat.txt");
    const undated = structuredClone(doc);
    undated.messages[2].timestampIso = undefined;
    undated.messages[2].timestampMs = undefined;
    const text = computeAnalytics([undated]).caveats.join(" ");
    expect(text).toMatch(/no usable timestamp/);
    expect(text).toMatch(/not a complete communication history/);
    expect(text).toMatch(/importance, closeness, intent, sentiment/);
    expect(computeAnalytics([undated]).overview.undatedRecords).toBe(1);
    expect(typeof computeAnalytics([ambiguous]).overview.totalRecords).toBe("number");
  });

  it("aggregates several conversations and gives a text alternative", () => {
    const b = makeDoc(IOS_DIRECT_SAMPLE, "WhatsApp Chat with Dana Reyes.txt");
    const both = computeAnalytics([doc, b]);
    expect(both.overview.conversations).toBe(2);
    expect(both.overview.totalRecords).toBe(doc.messages.length + b.messages.length);
    const text = analyticsToText(both);
    expect(text).toContain("By weekday:");
    expect(text).toContain("Notes:");
    expect(text).toContain("Alice Nakamura");
  });

  it("handles an empty conversation without dividing by zero", () => {
    const empty = { ...doc, messages: [], participants: [] } as ChatDocument;
    const r = computeAnalytics([empty]);
    expect(r.overview.totalRecords).toBe(0);
    expect(r.time.busiest.day).toBe(null);
    expect(r.participants).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ CSV */

/** Minimal RFC 4180 reader used to prove the output is structurally valid. */
function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const text = input.replace(/^\ufeff/, "");
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\r" && text[i + 1] === "\n") { row.push(field); rows.push(row); row = []; field = ""; i += 1; }
    else field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

describe("CSV export", () => {
  const doc = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");

  it("has stable columns, a BOM, CRLF rows and one row per record", () => {
    const csv = toCsv(doc, doc.messages);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    const rows = parseCsv(csv);
    expect(rows[0]).toEqual([...CSV_COLUMNS]);
    expect(rows).toHaveLength(doc.messages.length + 1);
    expect(rows.every((r) => r.length === CSV_COLUMNS.length)).toBe(true);
    expect(toCsv(doc, doc.messages, { bom: false }).charCodeAt(0)).toBe("c".charCodeAt(0));
  });

  it("round-trips commas, quotes, multiline bodies and Unicode", () => {
    const tricky = makeDoc('[12/05/2024, 09:41:22] Zoë: He said "hi", then left\nsecond line, with comma\n日本語 😀', "t _chat.txt");
    const rows = parseCsv(toCsv(tricky, tricky.messages));
    const body = rows[1][CSV_COLUMNS.indexOf("body")];
    expect(body).toBe(tricky.messages[0].body);
    expect(body).toContain("\n");
    expect(rows[1][CSV_COLUMNS.indexOf("sender")]).toBe("Zoë");
  });

  it("neutralizes formula-looking text cells but never numeric columns, and can be turned off", () => {
    expect(csvField("=SUM(A1)", { text: true, neutralize: true })).toBe("'=SUM(A1)");
    expect(csvField("@cmd", { text: true, neutralize: true })).toBe("'@cmd");
    expect(csvField("-5", { text: true, neutralize: true })).toBe("'-5");
    expect(csvField(-5)).toBe("-5");
    expect(csvField("plain", { text: true, neutralize: true })).toBe("plain");
    const evil = makeDoc("[12/05/2024, 09:41:22] =Mallory: =HYPERLINK(\"http://x\",\"y\")", "e _chat.txt");
    const rows = parseCsv(toCsv(evil, evil.messages));
    expect(rows[1][CSV_COLUMNS.indexOf("body")].startsWith("'=")).toBe(true);
    expect(rows[1][CSV_COLUMNS.indexOf("sender")].startsWith("'=")).toBe(true);
    const raw = parseCsv(toCsv(evil, evil.messages, { neutralizeFormulas: false }));
    expect(raw[1][CSV_COLUMNS.indexOf("body")].startsWith("=")).toBe(true);
  });

  it("lists only attachments from the selected categories", () => {
    const rows = parseCsv(toCsv(doc, doc.messages, { mediaCategories: ["image"] }));
    const count = rows.slice(1).reduce((n, r) => n + Number(r[CSV_COLUMNS.indexOf("attachment_count")]), 0);
    const images = doc.messages.flatMap((m) => m.attachments).filter((a) => a.category === "image").length;
    expect(count).toBe(images);
  });
});

/* ------------------------------------------------- export options and files */

describe("export options", () => {
  const doc = makeDoc(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const opts = (o: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...o });

  it("applies media category and include-media rules uniformly", () => {
    const img = { category: "image" as const };
    expect(categoryAllowed(img, {})).toBe(true);
    expect(categoryAllowed(img, { mediaCategories: [] })).toBe(true);
    expect(categoryAllowed(img, { mediaCategories: ["video"] })).toBe(false);
    expect(mediaAllowed(img, { includeMedia: false, mediaCategories: undefined })).toBe(false);
    expect(mediaAllowed(img, { includeMedia: true, mediaCategories: ["image"] })).toBe(true);
  });

  it("sanitizes title and header and defaults to the conversation title", () => {
    expect(exportTitle(doc, {})).toBe(doc.title);
    expect(exportTitle(doc, { title: "   " })).toBe(doc.title);
    expect(exportTitle(doc, { title: "  Case   42 \n notes " })).toBe("Case 42 notes");
    expect(exportTitle(doc, { title: "x".repeat(500) }).length).toBe(120);
    expect(exportHeader({ header: "a\r\nb" })).toBe("a\nb");
    expect(exportHeader({})).toBe("");
  });

  it("refuses raster exports above the limit with guidance and allows text formats", () => {
    expect(exportFeasibility("pdf", RASTER_MESSAGE_LIMIT)).toEqual({ ok: true });
    const refused = exportFeasibility("png", RASTER_MESSAGE_LIMIT + 1);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toMatch(/Narrow the date range/);
    expect(exportFeasibility("csv", 10_000_000)).toEqual({ ok: true });
    expect(exportFeasibility("zip", 10_000_000)).toEqual({ ok: true });
  });

  it("carries title and header into TXT and JSON, and keeps JSON schema and provenance", () => {
    const meta = { title: "Custom <b>Title</b>", header: "Prepared for review" };
    const txt = toTxt(doc, doc.messages, meta);
    expect(txt.split("\n")[0]).toBe("# Custom <b>Title</b>");
    expect(txt).toContain("# Prepared for review");
    const json = JSON.parse(toJson(doc, doc.messages, meta));
    expect(json.schemaVersion).toBe(1);
    expect(json.export.title).toBe("Custom <b>Title</b>");
    expect(json.export.header).toBe("Prepared for review");
    expect(json.export.recordCount).toBe(doc.messages.length);
    expect(json.conversation.detection.platform).toBe(doc.detection.platform);
    expect(json.generator.note).toMatch(/not WhatsApp identifiers/);
    expect(json.messages[0].id.startsWith("m-")).toBe(true);
  });

  it("describes the selection and builds an export summary", () => {
    expect(describeSelection(doc, opts())).toBe("entire conversation");
    expect(describeSelection(doc, opts({ selection: { mode: "selected", messageIds: ["m-1", "m-2"] } }))).toMatch(/2 individually selected/);
    expect(describeSelection(doc, opts({ selection: { mode: "date-range", dateFrom: Date.UTC(2024, 4, 12) } }))).toMatch(/2024-05-12 to open/);
    const summary = buildExportSummary(doc, doc.messages, opts({ title: "T", header: "H", mediaCategories: ["image"] }), new Date("2026-01-01T00:00:00Z")).join("\n");
    expect(summary).toContain("Title: T");
    expect(summary).toContain("categories: image");
    expect(summary).toContain("Generated locally: 2026-01-01T00:00:00.000Z");
    expect(summary).toMatch(/does not certify/);
  });

  it("selects exactly the requested messages (search results / selection)", () => {
    const ids = [doc.messages[1].id, doc.messages[3].id];
    const picked = selectMessages(doc, opts({ selection: { mode: "selected", messageIds: ids } }));
    expect(picked.map((m) => m.id)).toEqual(ids);
    const noSystem = selectMessages(doc, opts({ includeSystemEvents: false }));
    expect(noSystem.every((m) => !m.isSystemEvent)).toBe(true);
  });
});

describe("ZIP bundle", () => {
  it("contains CSV, JSON, TXT, HTML, manifests and only the selected media, with matching SHA-256 values", async () => {
    const zip = new JSZip();
    zip.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
    zip.file("IMG-20240512-WA0001.jpg", fakeJpeg());
    zip.file("PTT-20240513-WA0006.opus", fakeOggOpus());
    zip.file("report-final.pdf", fakePdf());
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await runImport({ file: asFile(bytes, "Trip.zip"), onStage: () => {} });
    const doc = result.conversations[0];
    const entriesById = new Map(result.inventory.entries.map((e) => [e.id, e]));
    const options: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, mediaCategories: ["image"], title: "Bundle Test", header: "Header line" };

    const bundle = await buildZipBundle({ doc, messages: doc.messages, options, entriesById });
    const out = await JSZip.loadAsync(await bundle.blob.arrayBuffer());
    const names = Object.keys(out.files).sort();
    for (const n of ["conversation.txt", "conversation.json", "conversation.csv", "conversation.html", "manifest.txt", "manifest.json"]) expect(names).toContain(n);
    const media = names.filter((n) => n.startsWith("media/") && !out.files[n].dir);
    expect(media).toEqual(["media/IMG-20240512-WA0001.jpg"]);
    expect(bundle.mediaIncluded).toBe(1);

    const manifest = JSON.parse(await out.file("manifest.json")!.async("string"));
    expect(manifest.manifestVersion).toBe(1);
    expect(manifest.conversation.title).toBe("Bundle Test");
    expect(manifest.summary.join("\n")).toContain("categories: image");
    const csvEntry = manifest.files.find((f: { path: string }) => f.path === "conversation.csv");
    const csvBytes = await out.file("conversation.csv")!.async("uint8array");
    expect(csvEntry.sizeBytes).toBe(csvBytes.length);
    const jpgManifest = manifest.media[0];
    const jpgBytes = await out.file(jpgManifest.path)!.async("uint8array");
    const { sha256OfBytes } = await import("@/core/integrity");
    expect(jpgManifest.sha256).toBe(await sha256OfBytes(jpgBytes));
    expect(jpgBytes.length).toBe(fakeJpeg().length);
    expect((await out.file("manifest.txt")!.async("string"))).toContain("Title: Bundle Test");

    const noMedia = await buildZipBundle({ doc, messages: doc.messages, options: { ...options, includeMedia: false }, entriesById });
    const out2 = await JSZip.loadAsync(await noMedia.blob.arrayBuffer());
    expect(Object.keys(out2.files).some((n) => n.startsWith("media/") && !out2.files[n].dir)).toBe(false);
    registry.revokeAll();
  });
});

/* --------------------------------------------- parser regression (Phase 2) */

describe("sender attribution is not lost to group-event phrases", () => {
  const one = (line: string) => makeDoc(`[12/05/2024, 09:41:22] ${line}`, "r _chat.txt").messages[0];

  it("keeps the sender for ordinary text that ends like a group event", () => {
    for (const line of ["Bob: I think she left", "Bob: yesterday I added Carol", "Bob: they removed the sign", "Bob: he made Dan admin"]) {
      const m = one(line);
      expect(m.senderName).toBe("Bob");
      expect(m.isSystemEvent).toBe(false);
    }
  });

  it("still classifies genuine group events as system events", () => {
    for (const line of ["Alice created group \"Trip\"", "Alice added Bob", "Bob left", "Alice changed the subject from \"A\" to \"B: C\""]) {
      const m = one(line);
      expect(m.isSystemEvent).toBe(true);
    }
  });
});
