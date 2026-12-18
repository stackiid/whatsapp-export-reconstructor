import { afterEach, beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseConversation, sourceReview, resolveTimestamp } from "@/core/parser";
import { dateComparison } from "@/core/calendar";
import { decodeTextBytes, hasDirectionalMarks } from "@/core/decoding";
import { migrateChatDocument } from "@/core/domain";
import { reparseSource, reviewKey, restoreMarks } from "@/core/review";
import { buildDayBuckets, buildIndex, EMPTY_FILTERS, searchIndex } from "@/core/search";
import { computeAnalytics } from "@/core/analytics";
import { DEFAULT_EXPORT_OPTIONS } from "@/core/export/options";
import { selectMessages, toJson, toTxt, describeSelection } from "@/core/export/serialize";
import { useApp } from "@/store";
import { loadState, saveState } from "@/core/storage";
import { installFakeIndexedDb, type FakeIdb } from "../helpers/fakeIndexedDb";

const sample = "[03/04/2025, 9:03 PM] Alex: First\n[04/05/2025, 9:04 PM] Sam: Last";
const file = (text = sample) => new File([text],"chat.txt");
const parse = (text: string) => parseConversation(text, { sourcePath: "chat.txt", sourceFileName: "chat.txt" });
const state = () => useApp.getState();

function checkCoverage(text: string) {
  const p = parse(text);
  const counts = Array.from({length:p.stats.lineCount},() => 0);
  const lines = text.split(/\r\n?|\n/);
  for (const r of [...p.messages,...p.unparsed,...p.review.separators]) {
    expect(r.sourceLineStart).toBeGreaterThanOrEqual(1);
    expect(r.sourceLineEnd).toBeGreaterThanOrEqual(r.sourceLineStart);
    for (let i=r.sourceLineStart; i<=r.sourceLineEnd; i++) counts[i-1]++;
    if ("text" in r) expect(r.text).toBe(lines.slice(r.sourceLineStart-1,r.sourceLineEnd).join("\n"));
  }
  expect(counts).toEqual(lines.map(() => 1));
  expect(p.review.lines).toEqual(lines);
  return p;
}

describe("synthetic transcript reference cases", () => {
  it.each(["\n","\r\n","\r"])("accounts for every line once with %j", newline => {
    const head = "unparsed ".repeat(80);
    const p = checkCoverage(["",head,"","[03/04/2025, 09:03] A: start","","","  end  ",
      "[04/04/2025, 11:xx] B: damaged","continued","[05/04/2025, 09:04] B: next",""].join(newline));
    expect(p.unparsed.map(b => [b.sourceLineStart,b.sourceLineEnd])).toEqual([[1,3],[8,9]]);
    expect(p.unparsed[0].text).toContain(head);
    expect(p.messages.map(m => m.body)).toEqual(["start\n\n\n  end  ","next"]);
    expect(p.review.separators[0].sourceLineStart).toBe(11);
  });

  it.each(["", "\n\n", "  \n\n"+sample, sample+"\n\n", "\n"+sample+"\n", "no header\nend", sample])("keeps leading, trailing and empty blocks %#", text => {
    checkCoverage(text);
  });

  it("keeps multilingual text, names, blank lines and clocks without a zone", () => {
    const p = checkCoverage("\u200f[13.04.2025، 9:07:09\u202fPM] Dr. A:Lab 🌙: سلام  مرحبا!\n\n  Hi!\n14-04-2025, 00:01 – +92 300 0000000: ok\n2025/04/15 10:20 - Zoë: hey");
    expect(p.messages.map(m => m.senderName)).toEqual(["Dr. A:Lab 🌙","+92 300 0000000","Zoë"]);
    expect(p.messages[0].body).toBe("سلام  مرحبا!\n\n  Hi!");
    expect(p.messages[0].rawTimestamp).toBe("13.04.2025، 9:07:09\u202fPM");
    expect(p.messages.map(m => m.timestampIso)).toEqual(["2025-04-13T21:07:09","2025-04-14T00:01:00","2025-04-15T10:20:00"]);
    expect(p.detection.platform).toBe("unknown");
    expect(hasDirectionalMarks("\u200f")).toBe(true);
    expect(hasDirectionalMarks("\u200f")).toBe(true);
  });

  it("recognizes only explicit markers and keeps the caption and unfamiliar text", () => {
    const body = ["Messages and calls are end-to-end encrypted.", "Rose added Kit",
      "Kit: <attached: sky.jpg>\n  Blue  sky\n\nclouds", "Rose: hello <This message was edited>",
      "Kit: This message was deleted.", "Rose: I missed voice call practice", "Rose: video is fun", "غیر معروف اطلاع",
      "Kit: image omitted", "Kit: missed voice call on the way", "Rose: <Edited> is a quote"];
    const p = checkCoverage(body.map((line,i) => `13/09/24, 08:${String(i).padStart(2,"0")} - ${line}`).join("\n"));
    expect(p.messages.map(m => m.isSystemEvent)).toEqual([true,true,false,false,true,false,false,false,false,false,false]);
    expect(p.messages[1].systemActor).toBe("Rose");
    expect(p.messages[2].body).toBe("  Blue  sky\n\nclouds");
    expect(p.messages[2].attachments[0].filename).toBe("sky.jpg");
    expect(p.messages[3]).toMatchObject({ marker: "edited", body: "hello <This message was edited>" });
    expect(p.messages[4]).toMatchObject({ marker: "deleted", senderName: "Kit" });
    expect(p.messages[6].attachments).toEqual([]);
    expect(p.messages[7].body).toBe(body[7]);
    expect(p.messages[8].attachments[0].source).toBe("omitted-marker");
    expect(p.messages[10].marker).toBeUndefined();
  });

  it("does not infer a group from a general encryption notice or merge accented names", () => {
    const p = parse(["Messages and calls are end-to-end encrypted.", "Zoë: yo", "Zoe: hi"].map(s => `13/03/25, 10:00 - ${s}`).join("\n"));
    expect(p.kind).toBe("direct");
    expect(p.participants).toHaveLength(2);
  });

  it.each(["utf-8","utf-16le","utf-16be"])("decodes a %s BOM and detects damaged endings", encoding => {
    const text = sample+" 💚 اردو";
    const utf8 = encoding === "utf-8";
    const bytes = Buffer.from("\ufeff"+text,utf8 ? "utf8" : "utf16le");
    if (encoding === "utf-16be") bytes.swap16();
    expect(decodeTextBytes(bytes)).toMatchObject({ text, lossy: false });
    expect(decodeTextBytes(Buffer.concat([bytes,Buffer.from([0xff])])).lossy).toBe(true);
  });

  it.each([["31/02/25","10:20",undefined],["13/12/25","24:00",undefined],["13/12/25","09:00:60",undefined],
    ["13/12/25","00:12","PM"],["29/02/23","10:20",undefined]])("leaves invalid date or time out of calendars %#", (date,time,meridiem) => {
    const t = resolveTimestamp(date,time,meridiem,"DD/MM/YYYY");
    expect(t.state).toBe("invalid");
    expect(t.iso).toBeUndefined();
    expect(t.ms).toBeUndefined();
  });

  it("ignores impossible dates as evidence and checks date conflicts after the format sample", () => {
    const p = parse(sample+"\n[31/02/2025, 17:31] R: impossible");
    expect(p.messages.map(m => m.dateState)).toEqual(["uncertain","uncertain","invalid"]);
    const late = parse(sample+"\n"+"13/04/25, 13:14 - A: ok\n".repeat(4050)+"04/14/25, 13:14 - A: conflict");
    expect(late.messages[0].dateState).toBe("uncertain");
    expect(late.messages.at(-1)?.timestampIso).toBe("2025-04-14T13:14:00");
    expect(parse("[02/02/2025, 12:00] A: hi").messages[0].dateState).toBe("automatic");
  });
});

describe("review and saved-source compatibility", () => {
  let db: FakeIdb;
  beforeEach(async () => { db = installFakeIndexedDb(); await state().clearSession({ alsoClearStorage: true }); });
  afterEach(async () => { db.failWrites(null); await state().clearSession({ alsoClearStorage: true }); db.uninstall(); });

  it("keeps uncertain dates out of calendar totals, filters and range exports, then resolves both choices", async () => {
    await state().importFile(file("private preface\n"+sample));
    const a = state().conversations[0];
    expect(dateComparison(a.messages[0].rawTimestamp).map(c => c.label)).toEqual(["3 April 2025","4 March 2025"]);
    expect(a.detection.dateOrder).toBe("unknown");
    expect(a.firstTimestampIso).toBeUndefined();
    expect(computeAnalytics([a]).overview).toMatchObject({ totalRecords: 2, undatedRecords: 2, distinctDays: 0 });
    expect(buildDayBuckets(a.messages)).toEqual([]);
    const index = buildIndex(a.messages);
    expect(searchIndex(index,a.messages,{ ...EMPTY_FILTERS, query: "First" }).hits).toHaveLength(1);
    expect(searchIndex(index,a.messages,{ ...EMPTY_FILTERS, dateFrom: 0 }).hits).toHaveLength(0);
    const range = { ...DEFAULT_EXPORT_OPTIONS, selection: { mode: "date-range" as const, dateFrom: 0 } };
    expect(selectMessages(a,range)).toEqual([]);
    expect(toJson(a,a.messages)).not.toContain("private preface");
    expect(JSON.stringify(a)).not.toContain("private preface");
    expect(sourceReview(a)?.unparsed[0].text).toBe("private preface");
    expect(sourceReview({ ...a })).toBeUndefined();
    for (const dateOrder of ["DD/MM/YYYY","MM/DD/YYYY"] as const) {
      state().setOverride(a.sourceArchiveId!,a.importSummary.sourceFilePath,{ dateOrder });
      await state().reparse(a.id);
      const b = state().conversations[0];
      expect(b.messages[0].dateState).toBe("confirmed");
      expect(b.firstTimestampIso).toBe(dateOrder === "DD/MM/YYYY" ? "2025-04-03T21:03:00" : "2025-03-04T21:03:00");
      expect(selectMessages(b,range)).toHaveLength(2);
      expect(searchIndex(state().indexes[b.id],b.messages,{ ...EMPTY_FILTERS, dateFrom: 0 }).hits).toHaveLength(2);
    }
  });

  it("reparses just one entry across same-name archives, preserving marks and sibling object identity", async () => {
    async function make(extra: string) {
      const zip = new JSZip();
      zip.file("chat.txt", sample+extra);
      zip.file("inner/chat.txt", sample);
      return new File([await zip.generateAsync({type:"arraybuffer"})],"same.zip");
    }
    await state().importFiles([await make("1"),await make("2")]);
    const [doc,...others] = state().conversations;
    expect(others).toHaveLength(3);
    const prev = state().indexes;
    state().setActiveConversation(doc.id);
    state().toggleMarkOn("pin",doc.messages[1].id);
    state().setOverride(doc.sourceArchiveId!,doc.importSummary.sourceFilePath,{ dateOrder: "DD/MM/YYYY" });
    await state().reparse();
    expect(state().conversations[0].detection.dateState).toBe("confirmed");
    expect(state().marks[doc.id].pins).toEqual([doc.messages[1].id]);
    others.forEach((other,i) => {
      expect(state().conversations[i+1]).toBe(other);
      expect(state().indexes[other.id]).toBe(prev[other.id]);
      expect(other.detection.dateState).toBe("uncertain");
    });
  });

  it.each(["Android direct", "Android group", "iPhone direct", "iPhone group"].flatMap(label =>
    (label.startsWith("iPhone") ? ["none","included","selected"] : ["none","included"]).map(media => [label,media])
  ))("synthetic %s, media %s, retains expected order and references", async (label,media) => {
    const group = label.endsWith("group");
    const iphone = label.startsWith("iPhone");
    const lines = ["Ana: Hello", ...(group ? ["Ana added Kit"] : []), "Sam: "+(media === "none" ? "<Media omitted>"
      : iphone ? "<attached: x.jpg>" : "x.jpg (file attached)"), "Ana: Last"];
    const text = lines.map((s,i) => (iphone ? `[3/14/25, 2:0${i}:15 PM] ` : `14/03/25, 14:0${i} - `)+s).join("\n");
    const zip = new JSZip().file("chat.txt",text);
    if (media !== "none") zip.file("x.jpg",new Uint8Array([255,216,255,224,0,16]));
    if (media === "selected") zip.file("chat.txt",text+ "\n[3/14/25, 2:09:15 PM] Sam: image omitted");
    await state().importFile(new File([await zip.generateAsync({type:"arraybuffer"})],"sample.zip"));
    const doc = state().conversations[0];
    expect(doc.kind).toBe(group ? "group" : "direct");
    expect(doc.sourcePlatform).toBe("unknown");
    expect(doc.messages.map(m => m.senderName)).toEqual(["Ana",...(group ? [undefined] : []),"Sam","Ana",...(media==="selected" ? ["Sam"] : [])]);
    expect(doc.messages[0].timestampIso).toBe(iphone ? "2025-03-14T14:00:15" : "2025-03-14T14:00:00");
    expect(doc.importSummary.attachmentsMatched).toBe(media === "none" ? 0 : 1);
    expect(doc.importSummary.attachmentsMissing).toBe(0);
    expect(doc.importSummary.attachmentsOmitted).toBe(media === "included" ? 0 : 1);
  });

  it("keeps a synthetic text-only Web ZIP partial after save, date correction and reload", async () => {
    const zip = new JSZip().file("Range.txt",sample);
    await state().importFile(new File([await zip.generateAsync({type:"arraybuffer"})],"Web.zip"));
    const a = state().conversations[0];
    expect(a.sourcePlatform).toBe("unknown");
    expect(await state().saveOnDevice(a.sourceArchiveId!)).toBe(true);
    state().setOverride(a.sourceArchiveId!,a.importSummary.sourceFilePath,{ platform:"web",partial:true,dateOrder:"MM/DD/YYYY" });
    await state().reparse(a.id);
    await state().clearSession({ alsoClearStorage:false });
    expect(await state().restoreStored()).toBe(true);
    const b = state().conversations[0];
    expect(b).toMatchObject({ historyScope:"partial", sourcePlatform:"web", dateConvention:"MM/DD/YYYY" });
    expect(JSON.parse(toJson(b,b.messages)).conversation.historyScope).toBe("partial");
    expect(toTxt(b,b.messages)).toContain("Partial history");
    expect(describeSelection(b,DEFAULT_EXPORT_OPTIONS)).toContain("partial export");
    expect(state().overrides[reviewKey(b)].partial).toBe(true);
  });

  it("pauses on changed boundaries and holds old unanchored marks until explicit review", async () => {
    await state().importFile(file());
    const a = state().conversations[0];
    expect(await state().saveOnDevice(a.sourceArchiveId!)).toBe(true);
    const legacy = { [a.id]: { bookmarks:[a.messages[0].id,"m-9-stale"],pins:[],favorites:[] } };
    await saveState("marks",legacy);
    await saveState("review-v2",undefined);
    await state().clearSession({ alsoClearStorage:false });
    expect(await state().restoreStored()).toBe(true);
    expect(state().marks[a.id]?.bookmarks).toBeUndefined();
    expect(state().heldMarks[a.id].bookmarks).toEqual(legacy[a.id].bookmarks);
    await state().reviewMarks(a.id,true);
    expect(state().marks[a.id].bookmarks).toEqual([a.messages[0].id]);
    const b = state().conversations[0];
    sourceReview(b)!.lines.splice(1,0,"new continuation");
    await expect(reparseSource(b,{ dateOrder:"DD/MM/YYYY" },() => {})).rejects.toThrow(/lines 1–1 to lines 1–2/);
    const stored = await loadState("marks");
    expect(restoreMarks([b],stored).held).toEqual({});
  });

  it("migrates normalized v1 dates conservatively without mutating the input", async () => {
    await state().importFile(file());
    const old = { ...state().conversations[0], schemaVersion:1, messages:state().conversations[0].messages.map(m =>
      ({...m,timestampIso:"2025-03-04T21:03:00",timestampMs:123})) };
    const next = migrateChatDocument(old);
    expect(next.schemaVersion).toBe(3);
    expect(next.messages[0]).toMatchObject({dateState:"uncertain",timestampIso:undefined,timestampMs:undefined});
    expect(old.messages[0].timestampMs).toBe(123);
  });
});
