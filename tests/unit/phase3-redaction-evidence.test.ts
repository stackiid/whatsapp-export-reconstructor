import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { fakeJpeg } from "../fixtures/samples";
import { buildChatDocument, parseConversation } from "@/core/parser";
import { EMPTY_RULES, previewRedaction, redactDocument, REDACTED_ATTACHMENT, REDACTED_BODY, REDACTED_TITLE, scanForLeaks, type RedactionRules } from "@/core/redaction";
import { findEmails, findPhones, isBoundary, nameParts } from "@/core/redaction/detect";
import { prepareExport } from "@/core/export/prepare";
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from "@/core/export/options";
import { toCsv } from "@/core/export/csv";
import { toHtml, toJson, toTxt } from "@/core/export/serialize";
import { buildDocumentationBundle, DOCUMENTATION_NOTES, buildTranscriptText } from "@/core/evidence";
import { runImport } from "@/core/pipeline";
import { sha256OfBlob, sha256OfBytes } from "@/core/integrity";
import { registry } from "@/core/resources";
import type { ChatDocument } from "@/core/types";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

const SAMPLE = [
  "[12/05/2024, 09:41:22] Alice Nakamura: Hi Bob, call me on +44 7700 900123",
  "[12/05/2024, 09:42:00] Bob Stone: Sure Alice. My email is bob.stone@example.com",
  "[12/05/2024, 09:43:10] Alice Nakamura: The code is Zebra-Quartz-77 please keep it private",
  "[12/05/2024, 09:44:00] Bob Stone: Thanks Nakamura-san, see you 2024-05-13 at 10:00",
  "[13/05/2024, 10:00:00] Carol: Bobsled team meets Friday",
  "[13/05/2024, 10:01:00] Alice Nakamura: \u200eIMG-20240513-WA0001.jpg (file attached)",
].join("\n");

function makeDoc(text = SAMPLE, name = "WhatsApp Chat with Bob Stone.txt"): ChatDocument {
  const parsed = parseConversation(text, { sourcePath: name, sourceFileName: name, mediaPresent: true, encoding: "utf-8", platform: "auto", dateOrder: "auto" });
  return buildChatDocument(parsed, {
    sourceFileName: name, sourcePath: name, sourceFilePath: name, parseDurationMs: 0, skippedLines: 0, unreferencedMediaCount: 0,
    attachmentsMatched: 0, attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
  } as Parameters<typeof buildChatDocument>[1]) as ChatDocument;
}

const rules = (r: Partial<RedactionRules>): RedactionRules => ({ ...EMPTY_RULES, ...r });
const idOf = (doc: ChatDocument, name: string) => doc.participants.find((p) => p.displayName === name)!.id;
const allText = (doc: ChatDocument) => JSON.stringify(doc);

/* ------------------------------------------------------------- detectors */

describe("redaction pattern finders", () => {
  it("finds phone numbers but not dates, times or short numbers", () => {
    const t = (s: string) => findPhones(s).map(([a, b]) => s.slice(a, b));
    expect(t("call +44 7700 900123 now")).toEqual(["+44 7700 900123"]);
    expect(t("(555) 123-4567")).toEqual(["(555) 123-4567"]);
    expect(t("07700900123")).toEqual(["07700900123"]);
    expect(t("on 2024-05-13 at 10:00")).toEqual([]);
    expect(t("12/05/2024 and 12.05.2024")).toEqual([]);
    expect(t("room 4021")).toEqual([]);
    expect(t("pi is 3.14159265")).toEqual([]);
    expect(t("1234567890123456789")).toEqual([]);
    expect(t("IMG-20240513-WA0001.jpg")).toEqual([]);
    expect(t("20240513123456")).toEqual([]);
    expect(t("order 20999999")).toEqual(["20999999"]);
  });

  it("finds email addresses including Unicode local parts", () => {
    const t = (s: string) => findEmails(s).map(([a, b]) => s.slice(a, b));
    expect(t("mail bob.stone@example.com, now")).toEqual(["bob.stone@example.com"]);
    expect(t("josé+tag@ex-ample.co.uk")).toEqual(["josé+tag@ex-ample.co.uk"]);
    expect(t("not an @ email")).toEqual([]);
  });

  it("checks word boundaries and splits name parts", () => {
    expect(isBoundary("Bobsled", 0, 3)).toBe(false);
    expect(isBoundary("hi Bob.", 3, 6)).toBe(true);
    expect(isBoundary("😀Bob", 2, 5)).toBe(true);
    expect(nameParts("Alice Nakamura")).toEqual(["Alice", "Nakamura"]);
    expect(nameParts("Jo")).toEqual([]);
    expect(nameParts("+44 7700 900123")).toEqual([]);
    expect(nameParts("山田太郎")).toEqual(["山田太郎"]);
  });
});

/* -------------------------------------------------------------- redaction */

describe("redactDocument", () => {
  const doc = makeDoc();
  const alice = idOf(doc, "Alice Nakamura");
  const bob = idOf(doc, "Bob Stone");

  it("does not modify the source document", () => {
    const before = JSON.stringify(doc);
    redactDocument(doc, rules({ participantIds: [alice, bob], phoneNumbers: true, emailAddresses: true, messageIds: [doc.messages[2].id] }));
    expect(JSON.stringify(doc)).toBe(before);
  });

  it("replaces selected participant names everywhere, with boundaries", () => {
    const r = redactDocument(doc, rules({ participantIds: [alice, bob] }));
    const out = r.doc;
    expect(out.messages[0].senderName).toBe("Participant 1");
    expect(out.messages[1].senderName).toBe("Participant 2");
    expect(out.messages[0].body).toContain("Hi Participant 2,");
    expect(out.messages[1].body).toContain("Sure Participant 1.");
    expect(out.messages[3].body).toContain("Thanks Participant 1-san");
    expect(out.messages[4].body).toBe("Bobsled team meets Friday");
    expect(out.messages[4].senderName).toBe("Carol");
    expect(out.participants.map((p) => p.displayName)).toEqual(["Participant 1", "Participant 2", "Carol"]);
    expect(out.title).toBe(REDACTED_TITLE);
    for (const secret of ["Alice", "Nakamura", "Bob Stone", "Stone"]) expect(allText(out)).not.toContain(secret);
    expect(r.summary.participantsRedacted).toBe(2);
    expect(r.summary.nameReplacements).toBeGreaterThan(5);
  });

  it("can limit redaction to full names when name parts are switched off", () => {
    const r = redactDocument(doc, rules({ participantIds: [alice], includeNameParts: false }));
    expect(r.doc.messages[3].body).toContain("Nakamura-san");
    expect(r.doc.messages[0].senderName).toBe("Participant 1");
  });

  it("redacts phone numbers and email addresses only when asked", () => {
    const plain = redactDocument(doc, rules({}));
    expect(plain.doc.messages[0].body).toContain("+44 7700 900123");
    const r = redactDocument(doc, rules({ phoneNumbers: true, emailAddresses: true }));
    expect(r.doc.messages[0].body).toBe("Hi Bob, call me on [phone number removed]");
    expect(r.doc.messages[1].body).toBe("Sure Alice. My email is [email address removed]");
    expect(r.doc.messages[3].body).toContain("2024-05-13 at 10:00");
    // Counts cover every scrubbed field, including evidence strings that quote source lines.
    expect(r.summary.phoneReplacements).toBeGreaterThanOrEqual(1);
    expect(r.summary.emailReplacements).toBeGreaterThanOrEqual(1);
  });

  it("removes selected message bodies and their attachments, and drops their diagnostics", () => {
    const target = doc.messages[2];
    const r = redactDocument(doc, rules({ messageIds: [target.id, doc.messages[5].id] }));
    expect(r.doc.messages[2].body).toBe(REDACTED_BODY);
    expect(r.doc.messages[2].diagnostics).toEqual([]);
    expect(r.doc.messages[5].attachments[0].filename).toBe(REDACTED_ATTACHMENT);
    expect(r.doc.messages[5].attachments[0].redacted).toBe(true);
    expect(r.doc.messages[5].attachments[0].entryId).toBeUndefined();
    expect(allText(r.doc)).not.toContain("Zebra-Quartz-77");
    expect(allText(r.doc)).not.toContain("IMG-20240513");
    expect(r.summary.bodiesRemoved).toBe(1);
    expect(r.summary.attachmentsRemoved).toBe(1);
    expect(r.protectedStrings.literals).toContain("The code is Zebra-Quartz-77 please keep it private");
  });

  it("removes content inside a date range, keeping timestamps and senders", () => {
    const from = Date.UTC(2024, 4, 13);
    const r = redactDocument(doc, rules({ dateRange: { fromMs: from } }));
    expect(r.doc.messages[4].body).toBe(REDACTED_BODY);
    expect(r.doc.messages[5].attachments[0].redacted).toBe(true);
    expect(r.doc.messages[0].body).not.toBe(REDACTED_BODY);
    expect(r.doc.messages[4].rawTimestamp).toBe(doc.messages[4].rawTimestamp);
    expect(r.doc.messages[4].senderName).toBe("Carol");
    expect(redactDocument(doc, rules({ dateRange: {} })).summary.bodiesRemoved).toBe(0);
  });

  it("removes individually selected attachments only", () => {
    const att = doc.messages[5].attachments[0];
    const r = redactDocument(doc, rules({ attachmentIds: [att.id] }));
    expect(r.doc.messages[5].attachments[0].redacted).toBe(true);
    expect(r.doc.messages[5].body).toBe(doc.messages[5].body);
  });

  it("replaces hash-derived ids with sequence ids so no hash of the original text survives", () => {
    const r = redactDocument(doc, rules({ participantIds: [alice] }));
    const text = allText(r.doc);
    for (const m of doc.messages) expect(text).not.toContain(m.id);
    for (const p of doc.participants) expect(text).not.toContain(p.id);
    expect(doc.messages.every((m) => /^m-\d+-/.test(m.id))).toBe(true);
    expect(r.doc.messages.map((m) => m.id)).toEqual(doc.messages.map((_, i) => `m-r${i + 1}`));
    expect(r.doc.id).toBe("c-redacted");
    expect(new Set(r.doc.messages.map((m) => m.senderId)).size).toBe(doc.participants.length);
  });

  it("scrubs provenance fields: source file name, evidence and diagnostics", () => {
    const named = makeDoc(SAMPLE, "WhatsApp Chat with Alice Nakamura.txt");
    const a = idOf(named, "Alice Nakamura");
    const r = redactDocument(named, rules({ participantIds: [a] }));
    expect(allText(r.doc)).not.toContain("Nakamura");
    const r2 = redactDocument(named, rules({ sourceFileNames: true }));
    expect(r2.doc.importSummary.sourceFileName).toContain("removed by redaction");
    expect(r2.doc.title).toBe(REDACTED_TITLE);
    expect(r2.summary.sourceFieldsReplaced).toBe(true);
  });

  it("previews affected records without exposing nothing extra and respects the limit", () => {
    const p = previewRedaction(doc, rules({ participantIds: [alice, bob], phoneNumbers: true }), 2);
    expect(p.items).toHaveLength(2);
    expect(p.changedRecords).toBeGreaterThan(2);
    expect(p.items[0].before.sender).toBe("Alice Nakamura");
    expect(p.items[0].after.sender).toBe("Participant 1");
    expect(previewRedaction(doc, EMPTY_RULES).changedRecords).toBe(0);
  });
});

/* --------------------------------------------------------------- leak scan */

describe("disclosure scan", () => {
  const doc = makeDoc();
  const alice = idOf(doc, "Alice Nakamura");
  const r = redactDocument(doc, rules({ participantIds: [alice], phoneNumbers: true, emailAddresses: true, messageIds: [doc.messages[2].id] }));

  it("passes clean output and reports kinds and counts only", () => {
    expect(scanForLeaks([{ name: "t.txt", text: toTxt(r.doc, r.doc.messages) }], r.protectedStrings)).toEqual([]);
  });

  it("detects names, phone variants, emails, removed text and file names", () => {
    const dirty = [
      "Contact Alice",
      "phone +447700900123 and +44 (7700) 900-123",
      "mail BOB.STONE@EXAMPLE.COM",
      "The code is Zebra-Quartz-77 please keep it private",
    ].join("\n");
    const findings = scanForLeaks([{ name: "Alice-notes.txt", text: dirty }], r.protectedStrings);
    const kinds = new Set(findings.map((f) => f.kind));
    for (const k of ["name", "phone", "email", "removed-text", "file-name"] as const) expect(kinds.has(k)).toBe(true);
    expect(findings.find((f) => f.kind === "phone")!.count).toBe(2);
    expect(JSON.stringify(findings)).not.toMatch(/Nakamura|Zebra|7700/);
  });

  it("is accent- and case-insensitive for names and ignores look-alike longer words", () => {
    const protectedStrings = { names: ["José"], phones: [], emails: [], literals: [] };
    expect(scanForLeaks([{ name: "a", text: "JOSE was here" }], protectedStrings)).toHaveLength(1);
    expect(scanForLeaks([{ name: "a", text: "Joseph was here" }], protectedStrings)).toHaveLength(0);
  });
});

/* ---------------------------------------------------- every output format */

describe("redacted exports leak nothing in any text format", () => {
  const doc = makeDoc();
  const alice = idOf(doc, "Alice Nakamura");
  const bob = idOf(doc, "Bob Stone");
  const options: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false, title: "Review set" };
  const prepared = prepareExport(doc, options, rules({ participantIds: [alice, bob], phoneNumbers: true, emailAddresses: true, messageIds: [doc.messages[2].id], sourceFileNames: true }));

  it("prepareExport selects first, then redacts and remaps the selection", () => {
    const sel = prepareExport(doc, { ...options, selection: { mode: "selected", messageIds: [doc.messages[0].id, doc.messages[3].id] } }, rules({ participantIds: [alice] }));
    expect(sel.messages.map((m) => m.id)).toEqual(["m-r1", "m-r4"]);
    expect(sel.options.selection.messageIds).toEqual(["m-r1", "m-r4"]);
    expect(sel.options.anonymizeMediaNames).toBe(true);
    const bySender = prepareExport(doc, { ...options, selection: { mode: "participants", participantIds: [alice] } }, rules({ participantIds: [alice] }));
    expect(bySender.messages.every((m) => m.senderName === "Participant 1")).toBe(true);
    expect(prepareExport(doc, options).redaction).toBeUndefined();
    expect(prepareExport(doc, options, EMPTY_RULES).doc).toBe(doc);
  });

  it("TXT, JSON, CSV and HTML contain no protected value and no original ids", async () => {
    const { doc: d, messages, options: o, protectedStrings } = prepared;
    const html = await toHtml(d, messages, o);
    const outputs = [
      { name: "a.txt", text: toTxt(d, messages, o) },
      { name: "a.json", text: toJson(d, messages, o) },
      { name: "a.csv", text: toCsv(d, messages) },
      { name: "a.html", text: html.html },
    ];
    expect(scanForLeaks(outputs, protectedStrings!)).toEqual([]);
    for (const out of outputs) {
      for (const m of doc.messages) expect(out.text).not.toContain(m.id);
      for (const secret of ["Alice", "Nakamura", "Stone", "7700", "example.com", "Zebra"]) expect(out.text).not.toContain(secret);
    }
  });

  it("the ZIP bundle and the documentation bundle pass the same scan, including entry names", async () => {
    const zip = new JSZip();
    zip.file("WhatsApp Chat with Bob Stone.txt", SAMPLE);
    zip.file("IMG-20240513-WA0001.jpg", fakeJpeg());
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await runImport({ file: asFile(bytes, "Bob Stone chat.zip"), onStage: () => {} });
    const source = result.conversations[0];
    const a = source.participants.find((p) => p.displayName === "Alice Nakamura")!.id;
    const prep = prepareExport(source, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: true }, rules({ participantIds: [a], sourceFileNames: true, phoneNumbers: true }));
    const entriesById = new Map(result.inventory.entries.map((e) => [e.id, e]));
    const out = await buildDocumentationBundle({
      doc: prep.doc,
      messages: prep.messages,
      options: prep.options,
      provenance: { archiveName: "[source file name removed by redaction]", archiveSha256: result.integrity.sha256, sourceFilePath: prep.doc.importSummary.sourceFilePath, parser: result.parser, importDiagnostics: result.diagnostics, importedAt: "2026-01-01T00:00:00.000Z" },
      entriesById,
      redaction: { summary: prep.redaction!.summary, rules: ["participant names (1)", "phone numbers"] },
      protectedStrings: prep.protectedStrings,
      now: new Date("2026-02-03T04:05:06Z"),
    });
    expect(out.leaks).toEqual([]);
    const zipOut = await JSZip.loadAsync(await out.blob.arrayBuffer());
    const names = Object.keys(zipOut.files);
    expect(names.some((n) => /Alice|Nakamura|Stone|IMG-2024/.test(n))).toBe(false);
    expect(names).toContain("media/attachment-0001.jpg");
    for (const n of names.filter((x) => !zipOut.files[x].dir && !x.startsWith("media/"))) {
      const text = await zipOut.file(n)!.async("string");
      expect(text).not.toMatch(/Alice|Nakamura|7700 900123/);
    }
    const manifest = JSON.parse(await zipOut.file("processing-manifest.json")!.async("string"));
    expect(manifest.media[0].originalPath).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toMatch(/IMG-2024/);
    registry.revokeAll();
  });

  it("a deliberate leak in a bundle input is caught by the integrated scan", async () => {
    const leaky = makeDoc();
    const bundle = await buildDocumentationBundle({
      doc: leaky,
      messages: leaky.messages,
      options: { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false },
      provenance: { archiveName: "x.zip", sourceFilePath: "x.txt", parser: { id: "whatsapp", version: "1.0.0" }, importDiagnostics: [] },
      entriesById: new Map(),
      protectedStrings: { names: ["Nakamura"], phones: ["+44 7700 900123"], emails: ["bob.stone@example.com"], literals: [] },
    });
    const kinds = new Set(bundle.leaks.map((l) => l.kind));
    expect(kinds.has("name")).toBe(true);
    expect(kinds.has("phone")).toBe(true);
    expect(kinds.has("email")).toBe(true);
  });
});

/* -------------------------------------------- documentation bundle (provenance) */

describe("documentation bundle", () => {
  async function build(overrides: Partial<Parameters<typeof buildDocumentationBundle>[0]> = {}) {
    const zip = new JSZip();
    zip.file("Trip _chat.txt", SAMPLE);
    zip.file("IMG-20240513-WA0001.jpg", fakeJpeg());
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const file = asFile(bytes, "Trip.zip");
    const result = await runImport({ file, onStage: () => {} });
    const doc = result.conversations[0];
    const bundle = await buildDocumentationBundle({
      doc,
      messages: doc.messages,
      options: { ...DEFAULT_EXPORT_OPTIONS, includeMedia: true, title: "Case file", header: "Reference 42" },
      provenance: { archiveName: "Trip.zip", archiveSha256: result.integrity.sha256, sourceFilePath: doc.importSummary.sourceFilePath, parser: result.parser, importDiagnostics: result.diagnostics, importedAt: "2026-01-01T00:00:00.000Z" },
      entriesById: new Map(result.inventory.entries.map((e) => [e.id, e])),
      now: new Date("2026-02-03T04:05:06Z"),
      ...overrides,
    });
    return { bundle, result, doc, file, zipOut: await JSZip.loadAsync(await bundle.blob.arrayBuffer()) };
  }

  it("contains the numbered transcript, processing record, manifest and media", async () => {
    const { zipOut, bundle } = await build();
    const names = Object.keys(zipOut.files).filter((n) => !zipOut.files[n].dir).sort();
    expect(names).toEqual(["media/IMG-20240513-WA0001.jpg", "processing-manifest.json", "processing-record.txt", "transcript.csv", "transcript.json", "transcript.txt"]);
    expect(bundle.mediaIncluded).toBe(1);
    registry.revokeAll();
  });

  it("numbers records sequentially and shows written and parsed timestamps, participant, type and source reference", async () => {
    const { zipOut, doc } = await build();
    const txt = await zipOut.file("transcript.txt")!.async("string");
    expect(txt).toContain("Reconstructed transcript: Case file");
    expect(txt).toContain("Reference 42");
    expect(txt).toContain(`Record 0001 of ${String(doc.messages.length).padStart(4, "0")}`);
    expect(txt).toContain(`Record ${String(doc.messages.length).padStart(4, "0")} of`);
    expect(txt).toContain("Timestamp as written: 12/05/2024, 09:41:22");
    expect(txt).toContain("Timestamp parsed: 2024-05-12 09:41:22 (wall clock as written, no timezone; precision second)");
    expect(txt).toContain("Participant: Alice Nakamura");
    expect(txt).toContain("Record type: text");
    expect(txt).toContain("Source data reference: Trip _chat.txt, lines 1-1");
    expect(txt).toContain("IMG-20240513-WA0001.jpg [image, matched]");
    const json = JSON.parse(await zipOut.file("transcript.json")!.async("string"));
    expect(json.records.map((r: { exportNumber: number }) => r.exportNumber)).toEqual(doc.messages.map((_, i) => i + 1));
    expect(json.records[0].timestampAsWritten).toBe("12/05/2024, 09:41:22");
    expect(json.documentationFormatVersion).toBe(1);
    expect(json.schemaVersion).toBe(1);
    registry.revokeAll();
  });

  it("records the archive hash, parser, schema, timestamp, diagnostics and transformation history", async () => {
    const { zipOut, file, result } = await build();
    const record = await zipOut.file("processing-record.txt")!.async("string");
    const expected = (await sha256OfBlob(file)).sha256!;
    expect(record).toContain(`File integrity hash (SHA-256): ${expected}`);
    expect(record).toContain("Processing timestamp (UTC): 2026-02-03T04:05:06.000Z");
    expect(record).toContain("Parser: WhatsApp parser whatsapp 1.0.0");
    expect(record).toContain("Schema version: 1");
    expect(record).toContain("Transformation history");
    for (const step of ["Archive read", "Parsed", "Selected", "Redaction", "Exported"]) expect(record).toContain(step);
    expect(record).toContain(`Import diagnostics (${result.diagnostics.length})`);
    const manifest = JSON.parse(await zipOut.file("processing-manifest.json")!.async("string"));
    expect(manifest.sourceArchive.sha256).toBe(expected);
    expect(manifest.redaction).toEqual({ applied: false });
    expect(manifest.transformationHistory.map((h: { step: string }) => h.step)).toEqual(["Archive read", "Parsed", "Selected", "Redaction", "Exported"]);
    registry.revokeAll();
  });

  it("lists SHA-256 values that match the bytes actually inside the bundle", async () => {
    const { zipOut, bundle } = await build();
    const manifestText = await zipOut.file("processing-manifest.json")!.async("string");
    const manifest = JSON.parse(manifestText);
    for (const f of manifest.files as { path: string; sha256: string; sizeBytes: number }[]) {
      const bytes = await zipOut.file(f.path)!.async("uint8array");
      expect(f.sizeBytes).toBe(bytes.length);
      expect(f.sha256).toBe(await sha256OfBytes(bytes));
    }
    const media = manifest.media[0];
    expect(media.sha256).toBe(await sha256OfBytes(await zipOut.file(media.path)!.async("uint8array")));
    expect(bundle.manifestSha256).toBe(await sha256OfBytes(new TextEncoder().encode(manifestText)));
    // The manifest cannot hold its own hash.
    expect(manifest.files.some((f: { path: string }) => f.path === "processing-manifest.json")).toBe(false);
    registry.revokeAll();
  });

  it("states why a hash is missing instead of omitting it", async () => {
    const { zipOut } = await build({
      provenance: { archiveName: "Trip.zip", archiveSha256Unavailable: "Web Crypto is not available in this context.", sourceFilePath: "Trip _chat.txt", parser: { id: "whatsapp", version: "1.0.0" }, importDiagnostics: [] },
    });
    const record = await zipOut.file("processing-record.txt")!.async("string");
    expect(record).toContain("not calculated (Web Crypto is not available in this context.)");
    registry.revokeAll();
  });

  it("uses neutral language: no claim of authenticity, proof, certification or admissibility", async () => {
    const { zipOut } = await build();
    const forbidden = /authentic|prove|proof|certif|guarantee|admissib|legally|court|tamper-?proof|verified true|genuine copy/i;
    for (const n of ["processing-record.txt", "transcript.txt"]) {
      let text = await zipOut.file(n)!.async("string");
      for (const note of DOCUMENTATION_NOTES) text = text.split(note).join("");
      expect(forbidden.test(text)).toBe(false);
    }
    const record = await zipOut.file("processing-record.txt")!.async("string");
    for (const note of DOCUMENTATION_NOTES) expect(record).toContain(note);
    expect(DOCUMENTATION_NOTES.join(" ")).toMatch(/does not show who created the archive/);
    registry.revokeAll();
  });

  it("can be cancelled between steps and writes nothing", async () => {
    const doc = makeDoc();
    let n = 0;
    await expect(
      buildDocumentationBundle({
        doc, messages: doc.messages, options: { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false },
        provenance: { archiveName: "x", sourceFilePath: "x", parser: { id: "whatsapp", version: "1.0.0" }, importDiagnostics: [] },
        entriesById: new Map(), shouldCancel: () => (n += 1) > 0,
      }),
    ).rejects.toThrow();
    expect(buildTranscriptText(doc, [], DEFAULT_EXPORT_OPTIONS)).toContain("Records in this file: 0");
  });
});
