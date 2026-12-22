import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  ANDROID_DASH_SAMPLE,
  ANDROID_GROUP_SAMPLE,
  HOSTILE_BODY_SAMPLE,
  IOS_DIRECT_SAMPLE,
  fakeJpeg,
  fakeMp4,
  fakeOggOpus,
  fakePdf,
  fakeWebp,
  tinyJpeg,
} from "../fixtures/samples";
import { detectSignature, isLikelySticker } from "@/core/signatures";
import { decodeTextBytes, normalizeForKey, stripDirectionalMarks } from "@/core/decoding";
import { couldBeHeader, splitSender, tokenizeLine } from "@/core/tokenizer";
import { detectFormat } from "@/core/detection";
import { extractAttachments, parseConversation, resolveTimestamp } from "@/core/parser";
import { ArchiveError, formatBytes, inspectArchive, isUnsafePath, mimeMatchesExtension, stableId } from "@/core/archive";
import { associateMedia } from "@/core/associate";
import { buildIndex, buildDayBuckets, findRanges, parseQuery, searchIndex, EMPTY_FILTERS } from "@/core/search";
import { buildChatDocument } from "@/core/parser";
import { selectMessages, toJson, toTxt, toHtml, registerEntryLookup } from "@/core/export/serialize";
import { DEFAULT_EXPORT_OPTIONS } from "@/core/export/options";
import { buildPdf } from "@/core/export/raster";
import { DEFAULT_LIMITS, type Platform } from "@/core/types";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

const parse = (text: string, fileName: string, platform?: Platform) =>
  parseConversation(text, {
    sourcePath: fileName,
    sourceFileName: fileName,
    mediaPresent: true,
    encoding: "utf-8",
    platform: platform ?? "auto",
    dateOrder: "auto",
  });

/* ------------------------------------------------------------ signatures */

describe("file signature detection", () => {
  it("identifies the media formats WhatsApp exports by magic bytes", () => {
    expect(detectSignature(fakeJpeg()).mime).toBe("image/jpeg");
    expect(detectSignature(fakeMp4()).mime).toBe("video/mp4");
    expect(detectSignature(fakeWebp()).mime).toBe("image/webp");
    expect(detectSignature(fakeOggOpus()).mime).toBe("audio/ogg");
    expect(detectSignature(fakePdf()).mime).toBe("application/pdf");
  });

  it("flags SVG as active content so it is never rendered", () => {
    const result = detectSignature(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"));
    expect(result.activeContent).toBe(true);
    expect(result.mime).toBe("image/svg+xml");
  });

  it("recognises ZIP nesting markers", () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    expect(detectSignature(zip).isArchive).toBe(true);
  });

  it("recognises sticker naming conventions and preserves ordinary photos", () => {
    expect(isLikelySticker("STI-20240513-WA0005.webp")).toBe(true);
    expect(isLikelySticker("STK-20240513-WA0006.webp")).toBe(true);
    expect(isLikelySticker("00000005-STICKER-2024-05-13.webp")).toBe(true);
    expect(isLikelySticker("STK-20240513-WA0006.jpg")).toBe(false);
    expect(isLikelySticker("IMG-20240513-WA0005.webp")).toBe(false);
  });
});

/* -------------------------------------------------------------- decoding */

describe("text decoding", () => {
  it("detects a UTF-8 BOM and strips it", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("[12/05/2024, 09:41:22] A: hi")]);
    const decoded = decodeTextBytes(bytes);
    expect(decoded.encoding).toBe("utf-8-bom");
    expect(decoded.text.startsWith("[")).toBe(true);
    expect(decoded.lossy).toBe(false);
  });

  it("decodes UTF-16LE exports", () => {
    const text = "[5/12/24, 9:41:22 AM] Dana: hi";
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < text.length; i += 1) bytes[2 + i * 2] = text.charCodeAt(i);
    const decoded = decodeTextBytes(bytes);
    expect(decoded.encoding).toBe("utf-16le");
    expect(decoded.text).toBe(text);
  });

  it("falls back to windows-1252 and reports the decode as lossy", () => {
    const bytes = new Uint8Array([0x5b, 0x31, 0x32, 0x92, 0x5d]); // 0x92 is a cp1252 smart quote
    const decoded = decodeTextBytes(bytes);
    expect(decoded.encoding).toBe("windows-1252");
    expect(decoded.lossy).toBe(true);
    // Browsers apply the WHATWG table (0x92 -> U+2019). Node built without full
    // ICU maps single-byte labels by identity, so only the shape is asserted:
    // the byte became exactly one character and never a replacement char.
    expect(decoded.text).toHaveLength(5);
    expect(decoded.text).not.toContain("\ufffd");
    expect(decoded.evidence.join(" ")).toMatch(/windows-1252/);
  });

  it("folds case and diacritics for search keys but preserves display text", () => {
    expect(normalizeForKey("Café Über \u200eStreet")).toBe("cafe uber street");
    expect(stripDirectionalMarks("\u200eIMG-1.jpg")).toBe("IMG-1.jpg");
  });
});

/* -------------------------------------------------------- tokenizing */

describe("boundary tokenizer", () => {
  it("splits Android bracketed headers with seconds", () => {
    const token = tokenizeLine("[12/05/2024, 09:41:22] Alice Nakamura: Hello there");
    expect(token.matched).toBe(true);
    if (!token.matched) return;
    expect(token.pattern.id).toBe("bracketed-24h-seconds");
    expect(token.dateRaw).toBe("12/05/2024");
    expect(token.timeRaw).toBe("09:41:22");
    expect(token.remainder).toBe("Alice Nakamura: Hello there");
  });

  it("splits iOS 12-hour headers and keeps the meridiem separate", () => {
    const token = tokenizeLine("[5/12/24, 9:41:22 AM] Dana Reyes: hi");
    expect(token.matched).toBe(true);
    if (!token.matched) return;
    expect(token.pattern.id).toBe("bracketed-12h");
    expect((token.meridiem ?? "").replace(/\s/g, "").toUpperCase()).toBe("AM");
  });

  it("splits the older Android dash format", () => {
    const token = tokenizeLine("12/05/2024, 09:41 - Alice: Hello");
    expect(token.matched).toBe(true);
    if (!token.matched) return;
    expect(token.pattern.id).toBe("dash-24h");
    expect(token.remainder).toBe("Alice: Hello");
  });

  it("does not treat an ordinary continuation line as a header", () => {
    expect(couldBeHeader("and a third.")).toBe(false);
    expect(tokenizeLine("See you at 10:30 tomorrow").matched).toBe(false);
  });

  it("keeps names with punctuation and bodies containing colons intact", () => {
    const split = splitSender("Carol O'Doherty: Meet at 12:30 tomorrow");
    expect(split.sender).toBe("Carol O'Doherty");
    expect(split.body).toBe("Meet at 12:30 tomorrow");
    expect(split.confident).toBe(true);
  });

  it("reports a missing sender delimiter instead of inventing one", () => {
    const split = splitSender("Messages and calls are end-to-end encrypted. Tap to learn more.");
    expect(split.sender).toBeUndefined();
    expect(split.confident).toBe(false);
  });
});

/* ------------------------------------------------------------- detection */

describe("format detection", () => {
  it("infers day-first layout without guessing a device from brackets", () => {
    const result = detectFormat({
      text: ANDROID_GROUP_SAMPLE,
      encoding: "utf-8",
      fileName: "Trip _chat.txt",
      siblingNames: [],
      mediaPresent: true,
    });
    expect(result.platform).toBe("unknown");
    expect(result.platformConfidence).toBe("low");
    expect(result.dateOrder).toBe("DD/MM/YYYY");
    expect(result.dateOrderAmbiguous).toBe(false);
    expect(result.clock).toBe("24h");
    expect(result.platformEvidence.length).toBeGreaterThan(0);
  });

  it("infers month-first layout without guessing a device from AM/PM", () => {
    const result = detectFormat({
      text: IOS_DIRECT_SAMPLE,
      encoding: "utf-8",
      fileName: "WhatsApp Chat with Dana Reyes.txt",
      siblingNames: [],
      mediaPresent: true,
    });
    expect(result.platform).toBe("unknown");
    expect(result.clock).toBe("12h");
    expect(result.dateOrder).toBe("MM/DD/YYYY");
    expect(result.dateOrderAmbiguous).toBe(false);
  });

  it("flags ambiguity when no component exceeds 12 instead of guessing silently", () => {
    const text = "[01/02/2024, 09:41:22] Alice: hi\n[02/03/2024, 10:41:22] Bob: hello\n";
    const result = detectFormat({ text, encoding: "utf-8", fileName: "_chat.txt", siblingNames: [], mediaPresent: false });
    expect(result.dateOrderAmbiguous).toBe(true);
    expect(result.dateOrderConfidence).toBe("low");
    expect(result.dateOrderEvidence.join(" ")).toMatch(/cannot be told apart/i);
  });

  it("reports unknown platform when no header shape matches", () => {
    const result = detectFormat({
      text: "just some notes\nno timestamps at all\n",
      encoding: "utf-8",
      fileName: "notes.txt",
      siblingNames: [],
      mediaPresent: false,
    });
    expect(result.platform).toBe("unknown");
    expect(result.firstHeaderLine).toBe(-1);
  });
});

/* ---------------------------------------------------------- timestamps */

describe("timestamp resolution", () => {
  it("builds a wall-clock ISO string and keeps second precision", () => {
    const result = resolveTimestamp("12/05/2024", "09:41:22", undefined, "DD/MM/YYYY");
    expect(result.iso).toBe("2024-05-12T09:41:22");
    expect(result.precision).toBe("second");
    expect(result.diagnostics).toHaveLength(0);
  });

  it("converts a 12-hour meridiem correctly, including noon and midnight", () => {
    expect(resolveTimestamp("5/13/24", "8:03:07", "PM", "MM/DD/YYYY").iso).toBe("2024-05-13T20:03:07");
    expect(resolveTimestamp("5/13/24", "12:00:00", "AM", "MM/DD/YYYY").iso).toBe("2024-05-13T00:00:00");
    expect(resolveTimestamp("5/13/24", "12:30:00", "PM", "MM/DD/YYYY").iso).toBe("2024-05-13T12:30:00");
  });

  it("holds an impossible confirmed date for review without swapping it", () => {
    const result = resolveTimestamp("05/25/2024", "09:41", undefined, "DD/MM/YYYY");
    expect(result.iso).toBeUndefined();
    expect(result.diagnostics.join(" ")).toMatch(/impossible under DD\/MM\/YYYY/);
  });

  it("leaves an unparseable timestamp unparsed but keeps the raw string", () => {
    const result = resolveTimestamp("99/99/2024", "09:41", undefined, "DD/MM/YYYY");
    expect(result.iso).toBeUndefined();
    expect(result.precision).toBe("unknown");
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it("documents the two-digit year pivot", () => {
    const result = resolveTimestamp("5/12/24", "9:41", "AM", "MM/DD/YYYY");
    expect(result.iso).toBe("2024-05-12T09:41:00");
    expect(result.diagnostics.join(" ")).toMatch(/two-digit year/i);
  });
});

/* ---------------------------------------------------------- attachments */

describe("attachment reference extraction", () => {
  it("reads iOS <attached:> markers and keeps any caption", () => {
    const result = extractAttachments("<attached: report-final.pdf> see page 3");
    expect(result.attachments).toHaveLength(1);
    expect(result.attachments[0].filename).toBe("report-final.pdf");
    expect(result.attachments[0].category).toBe("document");
    expect(result.attachments[0].source).toBe("explicit");
    expect(result.body).toBe("see page 3");
  });

  it("reads Android '(file attached)' markers and strips invisible marks", () => {
    const result = extractAttachments("\u200eIMG-20240512-WA0001.jpg (file attached)");
    expect(result.attachments[0].filename).toBe("IMG-20240512-WA0001.jpg");
    expect(result.attachments[0].category).toBe("image");
    expect(result.body).toBe("");
  });

  it("classifies stickers from the STI- filename convention", () => {
    expect(extractAttachments("\u200eSTI-20240513-WA0005.webp (file attached)").attachments[0].category).toBe("sticker");
  });

  it("identifies omitted media without guessing a file", () => {
    const result = extractAttachments("\u200e<Media omitted>");
    expect(result.attachments).toHaveLength(1);
    expect(result.attachments[0].status).toBe("omitted");
    expect(result.attachments[0].source).toBe("omitted-marker");
    expect(result.attachments[0].filename).toBeUndefined();
  });

  it("maps omitted words to the right category", () => {
    expect(extractAttachments("video omitted").attachments[0].category).toBe("video");
    expect(extractAttachments("sticker omitted").attachments[0].category).toBe("sticker");
    expect(extractAttachments("GIF omitted").attachments[0].impliedType).toBe("gif");
    expect(extractAttachments("voice note omitted").attachments[0].category).toBe("audio");
    expect(extractAttachments("contact card omitted").attachments[0].impliedType).toBe("contact");
  });

  it("leaves ordinary text alone", () => {
    const result = extractAttachments("Meet at 12:30 tomorrow, bring the report.pdf if you can");
    expect(result.attachments).toHaveLength(0);
    expect(result.body).toContain("report.pdf");
  });
});

/* --------------------------------------------------------------- parser */

describe("conversation reconstruction (Android group sample)", () => {
  const result = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");

  it("keeps every record, including system events", () => {
    expect(result.stats.messageCount).toBe(9);
    expect(result.stats.systemEventCount).toBe(2);
    expect(result.unparsed).toHaveLength(0);
  });

  it("preserves source order and line ranges", () => {
    expect(result.messages.map((m) => m.sequence)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(result.messages[2].sourceLineStart).toBe(3);
    expect(result.messages[2].sourceLineEnd).toBe(5);
  });

  it("rebuilds multiline bodies with their line breaks", () => {
    expect(result.messages[2].body).toBe("Morning\nThis is a second line of the same message\nand a third.");
    expect(result.stats.multilineCount).toBe(1);
  });

  it("identifies participants from the export only", () => {
    expect(result.participants.map((p) => p.displayName)).toEqual(["Alice Nakamura", "Bob", "Carol O'Doherty"]);
    // The group event names Alice but has no sender, so it is not counted as hers.
    expect(result.participants.map((p) => p.messageCount)).toEqual([2, 3, 2]);
    expect(result.kind).toBe("group");
  });

  it("keeps group events distinct from ordinary messages and names the actor", () => {
    const added = result.messages[6];
    expect(added.isSystemEvent).toBe(true);
    expect(added.systemActor).toBe("Alice Nakamura");
    expect(added.senderName).toBeUndefined();
    expect(added.type).toBe("system");
  });

  it("does not misread a body that looks like a timestamp", () => {
    const last = result.messages[8];
    expect(last.senderName).toBe("Bob");
    expect(last.body).toBe("Meet at 12:30 tomorrow");
  });

  it("keeps the original timestamp string on every record", () => {
    for (const message of result.messages) {
      expect(message.rawTimestamp.length).toBeGreaterThan(0);
      expect(message.timestampIso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    }
    expect(result.messages[0].rawTimestamp).toContain("12/05/2024");
  });

  it("generates deterministic internal ids", () => {
    const again = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
    expect(again.messages.map((m) => m.id)).toEqual(result.messages.map((m) => m.id));
    expect(stableId("abc")).toBe(stableId("abc"));
    expect(stableId("abc")).not.toBe(stableId("abd"));
  });

  it("derives a title from the export filename, not from invented content", () => {
    expect(result.title).toBe("Trip");
    expect(parse(IOS_DIRECT_SAMPLE, "WhatsApp Chat with Dana Reyes.txt").title).toBe("Dana Reyes");
  });

  it("classifies attachment-bearing records by type", () => {
    expect(result.messages[1].type).toBe("image");
    expect(result.messages[4].type).toBe("video");
    expect(result.messages[5].type).toBe("sticker");
    expect(result.messages[7].type).toBe("audio");
    expect(result.messages[3].type).toBe("unknown");
    expect(result.messages[8].type).toBe("text");
  });
});

describe("conversation reconstruction (iOS direct sample)", () => {
  const result = parse(IOS_DIRECT_SAMPLE, "WhatsApp Chat with Dana Reyes.txt");

  it("detects two participants and a direct conversation with unknown origin", () => {
    expect(result.detection.platform).toBe("unknown");
    expect(result.participants).toHaveLength(2);
    expect(result.kind).toBe("direct");
  });

  it("resolves <attached:> references and omitted markers", () => {
    expect(result.messages[1].attachments[0].filename).toBe("report-final.pdf");
    expect(result.messages[1].type).toBe("document");
    expect(result.messages[2].attachments[0].status).toBe("omitted");
    expect(result.messages[2].type).toBe("image");
  });

  it("marks a message-level event while keeping its sender", () => {
    const missed = result.messages[4];
    expect(missed.isSystemEvent).toBe(true);
    expect(missed.senderName).toBe("Dana Reyes");
    expect(missed.body).toBe("Missed voice call");
  });

  it("honours a manual platform override and records that it was overridden", () => {
    const forced = parse(IOS_DIRECT_SAMPLE, "Message.txt", "android");
    expect(forced.detection.platform).toBe("android");
    expect(forced.detection.platformEvidence.join(" ")).toMatch(/manually set/i);
  });
});

describe("conversation reconstruction (dash format, no media)", () => {
  const result = parse(ANDROID_DASH_SAMPLE, "_chat.txt");

  it("parses the dash variant and flags deleted-message markers as events", () => {
    expect(result.stats.messageCount).toBe(3);
    expect(result.messages[2].isSystemEvent).toBe(true);
    expect(result.messages[1].attachments[0].status).toBe("omitted");
  });
});

describe("unparseable content is kept, never dropped", () => {
  it("records a headerless preamble block with its line range", () => {
    const text = `Some preamble line\nAnother preamble line\n${ANDROID_DASH_SAMPLE}`;
    const result = parse(text, "_chat.txt");
    expect(result.unparsed).toHaveLength(1);
    expect(result.unparsed[0].sourceLineStart).toBe(1);
    expect(result.unparsed[0].text).toContain("preamble");
    expect(result.diagnostics.join(" ")).toMatch(/no recognizable timestamp header/i);
  });
});

/* --------------------------------------------------------------- archive */

async function buildTestArchive(): Promise<{ zipBytes: Uint8Array; names: string[] }> {
  const zip = new JSZip();
  zip.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
  zip.file("IMG-20240512-WA0001.jpg", fakeJpeg(4096));
  zip.file("VID-20240513-WA0004.mp4", fakeMp4(8192));
  zip.file("STI-20240513-WA0005.webp", fakeWebp(2048));
  zip.file("PTT-20240513-WA0006.opus", fakeOggOpus(2048));
  zip.file("report-final.pdf", fakePdf(4096));
  // JSZip normalizes ".." segments when writing, but keeps absolute paths, so
  // the absolute form is what a hostile archive can actually deliver here.
  // isUnsafePath() covers the ".." form directly in the unit test below.
  zip.file("/abs-escape.txt", "unsafe absolute path");
  const inner = new JSZip();
  inner.file("WhatsApp Chat with Dana Reyes.txt", IOS_DIRECT_SAMPLE);
  zip.file("Inner Chat.zip", await inner.generateAsync({ type: "uint8array" }));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return { zipBytes: bytes, names: Object.keys(zip.files) };
}

describe("archive inspection and safety limits", () => {
  it("rejects a file that is not a ZIP", async () => {
    const file = asFile(new TextEncoder().encode("not a zip at all"), "notes.txt");
    await expect(inspectArchive(file)).rejects.toBeInstanceOf(ArchiveError);
    await expect(inspectArchive(file)).rejects.toMatchObject({ code: "not-a-zip" });
  });

  it("inventories entries, nested archives and verified signatures", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory, zips } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));

    expect(inventory.validZip).toBe(true);
    expect(inventory.entries.length).toBeGreaterThanOrEqual(8);
    expect(inventory.nestedArchives).toHaveLength(1);
    expect(inventory.nestedArchives[0].depth).toBe(1);
    expect(inventory.maxDepthReached).toBe(1);
    expect(zips.size).toBe(2);

    const jpg = inventory.entries.find((e) => e.name === "IMG-20240512-WA0001.jpg")!;
    expect(jpg.signatureVerified).toBe(true);
    expect(jpg.mime).toBe("image/jpeg");
    expect(jpg.category).toBe("image");

    const webp = inventory.entries.find((e) => e.name === "STI-20240513-WA0005.webp")!;
    expect(webp.category).toBe("sticker");

    const opus = inventory.entries.find((e) => e.name === "PTT-20240513-WA0006.opus")!;
    expect(opus.category).toBe("audio");
    expect(opus.signatureVerified).toBe(true);

    const iosText = inventory.textEntries.find((e) => e.name === "WhatsApp Chat with Dana Reyes.txt");
    expect(iosText).toBeDefined();
    expect(iosText!.depth).toBe(1);
    expect(iosText!.containerPath).toBe("Inner Chat.zip");
  });

  it("flags and rejects unsafe entry paths instead of extracting them", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));
    expect(inventory.flags).toContain("path-traversal");
    expect(inventory.rejectedEntries.some((e) => e.name === "abs-escape.txt")).toBe(true);
    expect(inventory.violations.join(" ")).toMatch(/unsafe entry path/i);
    // The rejected entry must not be offered to the association engine.
    expect(inventory.mediaEntries.some((e) => e.name === "abs-escape.txt")).toBe(false);
    expect(inventory.textEntries.some((e) => e.name === "abs-escape.txt")).toBe(false);
  });

  it("enforces the entry limit and reports the violation", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"), {
      limits: { ...DEFAULT_LIMITS, maxEntries: 3 },
    });
    expect(inventory.entries.length).toBeLessThanOrEqual(3);
    expect(inventory.violations.join(" ")).toMatch(/entry limit/i);
  });

  it("stops at the configured nesting depth", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"), {
      limits: { ...DEFAULT_LIMITS, maxNestingDepth: 0 },
    });
    expect(inventory.nestedArchives).toHaveLength(0);
    expect(inventory.violations.join(" ")).toMatch(/depth limit/i);
  });

  it("refuses an archive above the size limit", async () => {
    const { zipBytes } = await buildTestArchive();
    await expect(
      inspectArchive(asFile(zipBytes, "big.zip"), { limits: { ...DEFAULT_LIMITS, maxArchiveBytes: 8 } }),
    ).rejects.toMatchObject({ code: "too-large" });
  });

  it("supports cancellation", async () => {
    const { zipBytes } = await buildTestArchive();
    await expect(inspectArchive(asFile(zipBytes, "Chats-sample.zip"), { shouldCancel: () => true })).rejects.toMatchObject({
      code: "cancelled",
    });
  });

  it("guards unsafe paths and mismatched extensions", () => {
    expect(isUnsafePath("../etc/passwd")).toBe(true);
    expect(isUnsafePath("/abs/path.txt")).toBe(true);
    expect(isUnsafePath("C:\\Windows\\file.txt")).toBe(true);
    expect(isUnsafePath("media/IMG-1.jpg")).toBe(false);
    expect(mimeMatchesExtension("image/jpeg", "jpg")).toBe(true);
    expect(mimeMatchesExtension("image/png", "jpg")).toBe(false);
    expect(mimeMatchesExtension("audio/ogg", "opus")).toBe(true);
    expect(formatBytes(1536)).toBe("1.5 KB");
  });
});

/* ----------------------------------------------------------- association */

describe("media association", () => {
  it("matches named files by evidence and counts omitted media separately", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));
    const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
    const doc = buildChatDocument(parsed, {
      sourceFileName: "Trip _chat.txt",
      sourceFilePath: "Trip _chat.txt",
      parseDurationMs: 1,
      skippedLines: 0,
      unreferencedMediaCount: 0,
      attachmentsMatched: 0,
      attachmentsMissing: 0,
      attachmentsAmbiguous: 0,
      attachmentsUnsupported: 0,
    });

    const result = associateMedia(doc, inventory);
    expect(result.matched).toBe(4);
    expect(result.missing).toBe(0);
    expect(result.omitted).toBe(1);
    expect(result.ambiguous).toBe(0);

    const photo = doc.messages[1].attachments[0];
    expect(photo.status).toBe("matched");
    expect(photo.originalPath).toBe("IMG-20240512-WA0001.jpg");
    expect(photo.size).toBeGreaterThan(0);

    const omitted = doc.messages[3].attachments[0];
    expect(omitted.status).toBe("omitted");
    expect(omitted.entryId).toBeUndefined();
  });


  it("keeps duplicate basenames ambiguous even when their sizes are equal", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));
    const source = inventory.mediaEntries.find((entry) => entry.name.endsWith(".jpg"))!;
    const duplicate = { ...source, id: "duplicate-entry", path: `duplicate/${source.name}` };
    const withDuplicate = { ...inventory, mediaEntries: [...inventory.mediaEntries, duplicate] };
    const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
    const doc = buildChatDocument(parsed, {
      sourceFileName: "Trip _chat.txt", sourceFilePath: "Trip _chat.txt", parseDurationMs: 1,
      skippedLines: 0, unreferencedMediaCount: 0, attachmentsMatched: 0,
      attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
    });
    const result = associateMedia(doc, withDuplicate);
    const photo = doc.messages.flatMap((message) => message.attachments).find((attachment) => attachment.filename === source.name)!;
    expect(result.ambiguous).toBeGreaterThan(0);
    expect(photo.status).toBe("ambiguous");
    expect(photo.entryId).toBeUndefined();
    expect(photo.candidateEntryIds).toEqual(expect.arrayContaining([source.id, duplicate.id]));
    expect(photo.statusReason).toMatch(/No file was attached/);
  });

  it("uses a unique exact archive path to disambiguate a duplicate basename", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));
    const source = inventory.mediaEntries.find((entry) => entry.name.endsWith(".jpg"))!;
    const pathEntry = { ...source, id: "path-entry", path: `media/${source.name}` };
    const duplicate = { ...source, id: "other-entry", path: `other/${source.name}` };
    const withPaths = { ...inventory, mediaEntries: [pathEntry, duplicate] };
    const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
    const doc = buildChatDocument(parsed, {
      sourceFileName: "Trip _chat.txt", sourceFilePath: "Trip _chat.txt", parseDurationMs: 1,
      skippedLines: 0, unreferencedMediaCount: 0, attachmentsMatched: 0,
      attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
    });
    const photo = doc.messages.flatMap((message) => message.attachments).find((attachment) => attachment.filename === source.name)!;
    photo.filename = `media/${source.name}`;
    associateMedia(doc, withPaths);
    expect(photo.status).toBe("matched");
    expect(photo.entryId).toBe(pathEntry.id);
    expect(photo.originalPath).toBe(pathEntry.path);
  });

  it("lists archive files that no message names instead of guessing an owner", async () => {
    const { zipBytes } = await buildTestArchive();
    const { inventory } = await inspectArchive(asFile(zipBytes, "Chats-sample.zip"));
    const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
    const doc = buildChatDocument(parsed, {
      sourceFileName: "Trip _chat.txt",
      sourceFilePath: "Trip _chat.txt",
      parseDurationMs: 1,
      skippedLines: 0,
      unreferencedMediaCount: 0,
      attachmentsMatched: 0,
      attachmentsMissing: 0,
      attachmentsAmbiguous: 0,
      attachmentsUnsupported: 0,
    });
    const result = associateMedia(doc, inventory);
    expect(result.unreferenced.some((e) => e.name === "report-final.pdf")).toBe(true);
  });
});

/* ---------------------------------------------------------------- search */

describe("search index", () => {
  const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const index = buildIndex(parsed.messages);

  it("indexes every record", () => {
    expect(index.totalMessages).toBe(9);
    expect(index.entries).toHaveLength(9);
  });

  it("finds a phrase across a multiline body", () => {
    const result = searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: '"second line of the same"' });
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].ranges.length).toBeGreaterThan(0);
  });

  it("is case- and accent-insensitive", () => {
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: "MORNING" }).hits).toHaveLength(1);
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: "nakamura" }).hits.length).toBeGreaterThan(0);
  });

  it("searches attachment filenames", () => {
    const result = searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: "IMG-20240512" });
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].filenameRanges.length).toBeGreaterThan(0);
    const withoutFilenames = searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: "IMG-20240512", searchFilenames: false });
    expect(withoutFilenames.hits).toHaveLength(0);
  });

  it("filters by participant, type and missing media", () => {
    const bob = parsed.participants.find((p) => p.displayName === "Bob")!;
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, participantIds: [bob.id] }).hits).toHaveLength(3);
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, types: ["sticker"] }).hits).toHaveLength(1);
    // No association pass has run here, so every referenced file is still "missing".
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, mediaState: "missing-media" }).hits).toHaveLength(4);
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, mediaState: "omitted-media" }).hits).toHaveLength(1);
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, mediaState: "with-media" }).hits).toHaveLength(0);
  });

  it("supports quoted phrases and AND semantics", () => {
    expect(parseQuery('"meet at" 12:30')).toEqual(["meet at", "12:30"]);
    expect(searchIndex(index, parsed.messages, { ...EMPTY_FILTERS, query: "meet nonexistentword" }).hits).toHaveLength(0);
  });

  it("computes highlight ranges against the original text", () => {
    expect(findRanges("Morning there", "morning")).toEqual([[0, 7]]);
  });

  it("groups records into days from the wall-clock timestamp", () => {
    const buckets = buildDayBuckets(parsed.messages);
    expect(buckets.map((b) => b.key)).toEqual(["2024-05-12", "2024-05-13"]);
    expect(buckets[0].count).toBe(4);
  });
});

/* ---------------------------------------------------------------- export */

describe("export serializers", () => {
  const parsed = parse(ANDROID_GROUP_SAMPLE, "Trip _chat.txt");
  const doc = buildChatDocument(parsed, {
    sourceFileName: "Trip _chat.txt",
    sourceFilePath: "Trip _chat.txt",
    parseDurationMs: 1,
    skippedLines: 0,
    unreferencedMediaCount: 0,
    attachmentsMatched: 0,
    attachmentsMissing: 0,
    attachmentsAmbiguous: 0,
    attachmentsUnsupported: 0,
  });

  it("selects everything by default and honours a date range", () => {
    expect(selectMessages(doc, DEFAULT_EXPORT_OPTIONS)).toHaveLength(9);
    const ranged = selectMessages(doc, {
      ...DEFAULT_EXPORT_OPTIONS,
      selection: { mode: "date-range", dateFrom: Date.UTC(2024, 4, 13), dateTo: Date.UTC(2024, 4, 14) },
    });
    expect(ranged).toHaveLength(5);
  });

  it("writes a readable transcript preserving order and attachment status", () => {
    const text = toTxt(doc, doc.messages);
    expect(text).toContain("[12/05/2024, 09:41:22]");
    expect(text).toContain("Alice Nakamura:");
    expect(text).toContain("[image:missing IMG-20240512-WA0001.jpg]");
    expect(text).toContain("[other:omitted]");
    expect(text.indexOf("Morning")).toBeLessThan(text.indexOf("Meet at 12:30 tomorrow"));
    expect(text).not.toContain("]]");
  });

  it("writes normalized JSON with schema version and detection evidence", () => {
    const json = JSON.parse(toJson(doc, doc.messages)) as {
      schemaVersion: number;
      conversation: { detection: { platformEvidence: string[] } };
      messages: { sourceLines: number[] }[];
    };
    expect(json.schemaVersion).toBe(3);
    expect(json.messages).toHaveLength(9);
    expect(json.messages[2].sourceLines).toEqual([3, 5]);
    expect(json.conversation.detection.platformEvidence.length).toBeGreaterThan(0);
  });

  it("preserves ambiguous attachment candidate references in JSON exports", () => {
    const copy = {
      ...doc,
      messages: doc.messages.map((message) => ({ ...message, attachments: message.attachments.map((attachment) => ({ ...attachment })) })),
    };
    const message = copy.messages.find((item) => item.attachments.length > 0)!;
    message.attachments[0] = {
      ...message.attachments[0],
      status: "ambiguous",
      statusReason: "Two archive paths match this basename.",
      candidateEntryIds: ["entry-a", "entry-b"],
    };
    const exported = JSON.parse(toJson(copy, copy.messages)) as { messages: { attachments: { status: string; statusReason?: string; candidateEntryIds?: string[] }[] }[] };
    const attachment = exported.messages.find((item) => item.attachments.length > 0)!.attachments[0];
    expect(attachment.status).toBe("ambiguous");
    expect(attachment.statusReason).toContain("Two archive paths");
    expect(attachment.candidateEntryIds).toEqual(["entry-a", "entry-b"]);
  });

  it("escapes imported content so it can never become live markup", async () => {
    registerEntryLookup(() => null);
    const hostile = parse(HOSTILE_BODY_SAMPLE, "hostile _chat.txt");
    const hostileDoc = buildChatDocument(hostile, {
      sourceFileName: "hostile _chat.txt",
      sourceFilePath: "hostile _chat.txt",
      parseDurationMs: 1,
      skippedLines: 0,
      unreferencedMediaCount: 0,
      attachmentsMatched: 0,
      attachmentsMissing: 0,
      attachmentsAmbiguous: 0,
      attachmentsUnsupported: 0,
    });
    expect(hostile.messages).toHaveLength(3);
    const { html } = await toHtml(hostileDoc, hostileDoc.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>steal()");
    expect(html).not.toContain("onload=\"pwn()\"");
    expect(html).toContain("&lt;img src=x onerror=");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("PDF writer", () => {
  it("produces a structurally valid single-page PDF", () => {
    const jpeg = tinyJpeg();
    const pdf = buildPdf([{ jpeg, widthPx: 794, heightPx: 1123 }]);
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/Filter /DCTDecode");
    expect(text).toContain("/Type /Page");

    const startxref = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    expect(Number.isFinite(startxref)).toBe(true);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");

    // Every xref offset must point at "<n> 0 obj".
    const entries = text.slice(startxref).split("\n").filter((line) => /^\d{10} 00000 n $/.test(line));
    expect(entries.length).toBe(5);
    for (const entry of entries) {
      const offset = Number(entry.slice(0, 10));
      expect(/^\d+ 0 obj/.test(text.slice(offset, offset + 16))).toBe(true);
    }
  });

  it("paginates multiple pages with correct kid references", () => {
    const pdf = buildPdf([
      { jpeg: tinyJpeg(), widthPx: 400, heightPx: 600 },
      { jpeg: tinyJpeg(), widthPx: 400, heightPx: 600 },
    ]);
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/Kids [3 0 R 6 0 R]");
  });
});
