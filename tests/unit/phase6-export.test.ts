import { afterEach, expect, it } from "vitest";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { useApp } from "@/store";
import { prepareExport } from "@/core/export/prepare";
import { DEFAULT_EXPORT_OPTIONS as opt, exportFeasibility } from "@/core/export/options";
import { EMPTY_RULES, scanForLeaks } from "@/core/redaction";
import { buildMany, checkArchive, digest, guard, reviewMedia } from "@/core/export/review";
import { buildExportSummary, toJson, toTxt } from "@/core/export/serialize";
import { printTranscript } from "@/core/export/print";
import { generateOutput } from "@/core/export/output";

const state = useApp.getState;
const story = [
  "13/05/2024, 09:00 - Noreen: Send Phoenix & July to user@example.org",
  "14/05/2024, 10:21 - Shahid: Original copy +92 300 1234567",
  "15/06/2024, 09:03 - Noreen: Garden walk 🌿",
  "16/06/2024, 09:03 - Shahid: invoice.pdf (file attached)",
].join("\n");
const file = (name: string, body = story) => new File([body], name + " _chat.txt", { type: "text/plain" });
async function fixture() {
  await state().importFiles([file("Office")]);
  return state().conversations[0];
}
afterEach(() => state().clearSession({ alsoClearStorage: false }));
const safe = {
  ...EMPTY_RULES,
  phoneNumbers: true,
  emailAddresses: true,
  customPhrases: ["PHOENIX & July"],
  sourceFileNames: true,
};
it("deduplicates marks, selections and complete matches while retaining chronological source order", async () => {
  const doc = await fixture();
  for (const mode of ["marked", "matches", "selected"] as const) {
    const result = prepareExport(doc, {
      ...opt,
      selection: { mode, messageIds: [doc.messages[2].id, doc.messages[0].id, doc.messages[2].id] },
    });
    expect(result.messages.map((m) => m.sequence)).toEqual([0, 2]);
    expect(result.doc.participants).toMatchObject([{ displayName: "Noreen", messageCount: 2 }]);
    expect(toJson(result.doc, result.messages)).not.toContain("Shahid");
    expect(toTxt(result.doc, result.messages)).not.toContain("Original copy");
  }
});
it("partitions each wall-clock month without overlap or lost unknown dates", async () => {
  const doc = await fixture();
  const partial = {
    ...doc,
    messages: [
      ...doc.messages,
      { ...doc.messages[1], id: "unknown", sequence: 4, timestampIso: undefined, timestampMs: undefined },
    ],
  };
  const partitions = ["2024-05", "2024-06", "undated"].map((month) =>
    prepareExport(partial, { ...opt, selection: { mode: "month", month } }),
  );
  expect(partitions.map((part) => part.messages.map((m) => m.sequence))).toEqual([[0, 1], [2, 3], [4]]);
});
it("replaces overlapping names, phrases, phone, email, source and marked text only on the copy", async () => {
  const doc = await fixture(),
    original = JSON.stringify(doc);
  const p = prepareExport(
    doc,
    { ...opt, meId: doc.participants[0].id },
    {
      ...safe,
      participantIds: doc.participants.map((x) => x.id),
      messageIds: [doc.messages[2].id],
      hideAttachmentNames: true,
    },
  );
  const text = toJson(p.doc, p.messages, p.options);
  expect(text).not.toMatch(/Phoenix|Noreen|Shahid|Garden walk|1234567|example.org|Office|invoice.pdf/i);
  expect(text).toContain("[phrase removed]");
  expect(p.options.meId).toEqual(p.messages[0].senderId);
  expect(JSON.stringify(doc)).toEqual(original);
  guard([{ name: "records.json", text }], p.protectedStrings);
});
it("the print data contains exactly the same redacted selection", async () => {
  const doc = await fixture();
  const part = prepareExport(doc, { ...opt, selection: { mode: "month", month: "2024-05" } }, safe);
  const data = await printTranscript(part);
  expect(data.rows.map((r) => r.text)).toEqual(part.messages.map((m) => m.body));
  expect(data.rows.map((r) => r.sequence)).toEqual([1, 2]);
  expect(data.header).toEqual("");
});
it("distinguishes oversized HTML media, category exclusions, text only and missing bytes", async () => {
  const doc = await fixture();
  const a = doc.messages[3].attachments[0];
  const rows = [{ ...doc.messages[3], attachments: [{ ...a, status: "matched" as const, entryId: "asset" }] }];
  const entries = new Map(state().entriesById);
  const entry = [...entries.values()][0];
  entries.set("asset", { ...entry, id: "asset", uncompressedSize: 12582913 });
  expect(reviewMedia(rows, opt, entries, "html").omitted[0].reason).toMatch(/12 MiB/);
  expect(reviewMedia(rows, opt, entries, "zip").files).toBe(1);
  expect(reviewMedia(rows, { ...opt, mediaCategories: ["video"] }, entries, "zip").omitted[0].reason).toMatch(
    /Category/,
  );
  expect(reviewMedia(rows, opt, entries, "csv").omitted[0].reason).toMatch(/References/);
  expect(reviewMedia(rows, opt, new Map(), "zip").omitted[0].reason).toMatch(/Unavailable/);
});
it("redaction checks escaped JSON, markup, CSV, raw text and filenames", () => {
  const protectedStrings = { names: [], phones: [], emails: [], literals: ['W&K "North"'] };
  for (const input of [
    { name: "item.json", text: JSON.stringify({ name: 'W&K "North"' }) },
    { name: "item.html", text: '<i title="W&amp;K &quot;North&quot;">' },
    { name: "item.csv", text: '"W&K ""North"""' },
    { name: 'W&K "North".txt', text: "" },
  ]) {
    expect(scanForLeaks([input], protectedStrings).length).toBeGreaterThan(0);
    expect(() => guard([input], protectedStrings)).toThrow(/blocked/);
  }
});
it("checks the final archive including a protected metadata value and the names of binary entries", async () => {
  const protectedStrings = { names: ["Violetmark"], phones: [], emails: [], literals: [] };
  for (const [path, data] of [
    ["media/Violetmark.jpg", "bytes"],
    ["processing-manifest.json", '{"field":"Violetmark"}'],
  ]) {
    const zip = new JSZip();
    zip.file(path, data);
    await expect(
      checkArchive(await zip.generateAsync({ type: "blob" }), protectedStrings, () => false),
    ).rejects.toThrow(/blocked/);
  }
});
it("writes one directory per chat including repeated record IDs, with independently verifiable checksums", async () => {
  await state().importFiles([file("East"), file("West", story + "\n17/06/2024, 09:04 - Shahid: west only")]);
  const parts = state().conversations.map((doc) => prepareExport(doc, opt, safe));
  expect(parts[0].messages[0].id).toBe(parts[1].messages[0].id);
  const bundle = await buildMany(parts, state().entriesById, () => false);
  const archive = await JSZip.loadAsync(await bundle.blob.arrayBuffer(), { checkCRC32: true });
  expect(bundle.files).toHaveLength(4);
  for (const file of bundle.files) {
    const bytes = await archive.file(file.path)!.async("uint8array");
    expect(file.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(file.sizeBytes).toEqual(bytes.byteLength);
    expect(new TextDecoder().decode(bytes).includes("west only")).toBe(file.path.startsWith("chat-002"));
  }
  expect(JSON.parse(bundle.manifest).chats.map((c: { records: number }) => c.records)).toEqual([4, 5]);
});
it("aborts before handing out any output and leaves the source reusable", async () => {
  const doc = await fixture();
  const part = prepareExport(doc, opt);
  await expect(
    generateOutput({
      format: "txt",
      parts: [part],
      entries: state().entriesById,
      provenance: {
        archiveName: "test",
        sourceFilePath: "test",
        parser: { id: "whatsapp", version: "1" },
        importDiagnostics: [],
      },
      ruleLabels: [],
      layout: async () => {
        throw new Error();
      },
      progress: () => {},
      stop: () => true,
    }),
  ).rejects.toThrow(/cancelled/);
  expect(toTxt(doc, doc.messages)).toContain("Garden walk");
});
it("hashes across chunk boundaries with SHA-256", async () => {
  const bytes = new Uint8Array(2097154);
  bytes[2097152] = 87;
  expect(await digest(new Blob([bytes]))).toBe(createHash("sha256").update(bytes).digest("hex"));
});
it.each(["pdf", "png"] as const)("honours the 30,000 limit for %s", (format) => {
  expect(exportFeasibility(format, 30000).ok).toBe(true);
  expect(exportFeasibility(format, 30001).ok).toBe(false);
});

it("counts only the selected removals, keeps the source totals and masks mentions of unselected senders", async () => {
  const doc = await fixture();
  const source = {
    ...doc,
    messages: doc.messages.map((m, i) => (i === 2 ? { ...m, body: "Shahid, meet at the garden" } : m)),
  };
  const p = prepareExport(
    source,
    { ...opt, selection: { mode: "selected", messageIds: [doc.messages[2].id] } },
    {
      ...safe,
      participantIds: doc.participants.map((x) => x.id),
      customPhrases: ["garden"],
      messageIds: [doc.messages[1].id],
      attachmentIds: [doc.messages[3].attachments[0].id],
    },
  );
  expect(p.redaction?.summary).toMatchObject({
    bodiesRemoved: 0,
    attachmentsRemoved: 0,
    phoneReplacements: 0,
    emailReplacements: 0,
  });
  expect(p.messages).toMatchObject([{ id: "m-r3", body: "Participant 2, meet at the [phrase removed]" }]);
  expect(p.doc.messages).toHaveLength(1);
  expect(buildExportSummary(p.doc, p.messages, p.options)).toContain("Records exported: 1 of 4");
});
