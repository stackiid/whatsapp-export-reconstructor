import { expect, test, afterEach, vi } from "vitest";
import type { ArchiveEntry, ArchiveInventory, ChatAttachment, ChatDocument } from "../../src/core/types";
import { archiveUsage, mediaScope, resolveAttachment, updateMediaSummary } from "../../src/core/associate";
import { changeLink, diagnosticsText } from "../../src/core/mediaLinks";
import { buildIndex } from "../../src/core/search";
import JSZip from "jszip";
import { useApp } from "@/store";
import { registry, ResourceRegistry } from "@/core/resources";
import { sourceReview, extractAttachments } from "@/core/parser";
import { migrateChatDocument } from "@/core/domain";
import { EMPTY_FILTERS, searchIndex } from "@/core/search";
import { toTxt, toHtml, toJson } from "@/core/export/serialize";
import { toCsv } from "@/core/export/csv";
import { DEFAULT_EXPORT_OPTIONS } from "@/core/export/options";
import { redactDocument, EMPTY_RULES } from "@/core/redaction";
import { detectSignature } from "@/core/signatures";

function file(id: string, containerPath: string, name: string, mime = "image/jpeg"): ArchiveEntry {
  return {
    archiveId: "ar",
    id,
    containerPath,
    path: (containerPath ? containerPath + "//" : "") + name,
    name: name.split("/").at(-1)!,
    extension: name.split(".").at(-1)!,
    depth: containerPath ? 1 : 0,
    kind: "media",
    signatureVerified: true,
    compressedSize: 24,
    uncompressedSize: 24,
    flags: [],
    mime,
    category: mime === "application/pdf" ? "document" : "image",
  };
}
function fixture() {
  const inventory = {
    archiveId: "ar",
    textEntries: [
      file("t1", "red.zip", "chat.txt"),
      file("t2", "blue.zip", "chat.txt"),
      file("t3", "", "main.txt"),
      file("t4", "", "x/chat.txt"),
      file("t5", "", "y/chat.txt"),
    ],
    mediaEntries: [
      file("r", "red.zip", "one.jpg"),
      file("b", "blue.zip", "one.jpg"),
      file("b2", "blue.zip", "two.jpg"),
      file("1", "", "a/p.jpg"),
      file("2", "", "b/p.jpg"),
      file("doc", "", "guide.pdf", "application/pdf"),
      file("x", "", "x/f/g.jpg"),
      file("y", "", "y/g.jpg"),
      file("u", "", "unused.jpg"),
      file("é", "", "café.jpg"),
    ],
  } as ArchiveInventory;
  const docs = inventory.textEntries.map(
    (e) =>
      ({
        id: "doc-" + e.id,
        sourceArchiveId: "ar",
        importSummary: { sourceFilePath: e.path },
        messages: [{ id: "m-" + e.id, body: "Private caption", text: "Private caption", type: "image", attachments: [] }],
      }) as unknown as ChatDocument,
  );
  function ref(i: number, filename: string, source = "explicit") {
    const list = docs[i].messages[0].attachments;
    const a = resolveAttachment(
      { filename, category: "image", source, id: "a-0-" + list.length } as ChatAttachment,
      mediaScope(docs[i], inventory),
    );
    list.push(a);
    return a;
  }
  return { inventory, docs, ref };
}

test("names are isolated by archive, nested ZIP and transcript folder", () => {
  const { inventory, docs, ref } = fixture();
  expect(ref(0, "one.jpg").entryId).toBe("r");
  expect(ref(1, "one.jpg").entryId).toBe("b");
  expect(ref(0, "two.jpg").status).toBe("missing");
  expect(ref(2, "one.jpg").status).toBe("missing");
  expect(ref(3, "g.jpg").entryId).toBe("x");
  expect(ref(4, "g.jpg").entryId).toBe("y");
  expect(ref(4, "x/f/g.jpg").status).toBe("missing");
  expect(mediaScope({ ...docs[2], sourceArchiveId: "other" }, inventory).entries).toHaveLength(0);
});
test("path, name, ambiguous, missing, omitted and unsupported references are distinguishable", () => {
  const { inventory, docs, ref } = fixture();
  expect(ref(2, "p.jpg").candidateEntryIds).toEqual(["1", "2"]);
  expect(ref(2, "c/p.jpg").status).toBe("missing");
  expect(ref(2, "b\\p.jpg")).toMatchObject({ entryId: "2", linkMethod: "path" });
  expect(ref(2, "guide.pdf")).toMatchObject({ status: "unsupported", entryId: "doc" });
  expect(ref(2, "", "omitted-marker").status).toBe("omitted");
  expect(ref(2, "cafe\u0301.jpg").entryId).toBe("é");
  expect(ref(2, "unused.JPG").status).toBe("missing");
  expect(updateMediaSummary(docs[2], inventory)).toMatchObject({
    matched: 2,
    omitted: 1,
    missing: 2,
    ambiguous: 1,
    unsupported: 1,
    linked: 3,
    manual: 0,
  });
  const usage = archiveUsage(inventory, docs);
  expect(usage.candidates.map((f) => f.id)).toEqual(["1"]);
  expect(usage.used).toBe(3);
  expect(usage.unreferenced.map((f) => f.id)).not.toContain("2");
});
test("archive use is the union across chats, with linked files counted before unresolved candidates", () => {
  const { inventory, docs, ref } = fixture();
  ref(0, "one.jpg");
  ref(1, "one.jpg");
  ref(2, "p.jpg");
  const second = {
    ...docs[2],
    id: "sibling",
    messages: [
      {
        ...docs[2].messages[0],
        attachments: [
          resolveAttachment(
            {
              ...docs[2].messages[0].attachments[0],
              filename: "a/p.jpg",
            },
            mediaScope(docs[2], inventory),
          ),
        ],
      },
    ],
  };
  const usage = archiveUsage(inventory, [...docs, second]);
  expect(usage.used).toBe(3);
  expect(usage.candidates.map((f) => f.id)).toEqual(["2"]);
  expect(usage.unreferenced.map((f) => f.id)).toEqual(["b2", "doc", "x", "y", "u", "é"]);
  for (const d of [...docs, second]) updateMediaSummary(d, inventory);
  const summary = diagnosticsText([...docs, second], inventory);
  expect(summary).toContain("Distinct source files in use · 3");
  expect(summary).not.toMatch(/\.zip|\.jpg|Private|\.txt|doc-t/);
});
test("manual link and undo preserve caption, restore candidates and reject files from a different export", async () => {
  const { inventory, docs, ref } = fixture();
  const original = ref(2, "p.jpg");
  const doc = docs[2];
  const entries = new Map(inventory.mediaEntries.map((e) => [e.id, e]));
  const index = buildIndex(doc.messages);
  await expect(changeLink(doc, inventory, entries, original.id, { entryId: "b" }, index)).rejects.toThrow();
  const changed = (await changeLink(doc, inventory, entries, original.id, { entryId: "2" }, index))!;
  expect(original.status).toBe("ambiguous");
  expect(changed.next.messages[0]).toMatchObject({
    body: "Private caption",
    attachments: [{ linkMethod: "manual", entryId: "2", filename: "p.jpg" }],
  });
  expect(changed.next.importSummary.attachmentsManual).toBe(1);
  const restored = (await changeLink(changed.next, inventory, entries, original.id, { undo: true }, changed.search))!;
  expect(restored.next.messages[0].attachments[0]).toEqual(original);
  expect(restored.next.importSummary.attachmentsManual).toBe(0);
});

const state = () => useApp.getState();
const jpeg = (value: number) => new Uint8Array([255, 216, 255, 224, 0, 16, 0, value]);
const txt = (line: string) => "14/07/2025, 13:05 - Alex: " + line + "\nPrivate caption\n14/07/2025, 13:06 - Rosa: OK";
const archive = async (zip: JSZip) => new File([await zip.generateAsync({ type: "arraybuffer" })], "batch.zip");
afterEach(async () => {
  vi.restoreAllMocks();
  await state().clearSession({ alsoClearStorage: false });
});

test("real nested ZIPs keep distinct original bytes for two identical photo names", async () => {
  const root = new JSZip();
  await Promise.all(
    [1, 2].map(async (i) => {
      const chat = new JSZip().file(
        "_chat.txt",
        txt("same.jpg (file attached)") + "\n14/07/2025, 13:07 - Alex: <attached: only-one.jpg>",
      );
      chat.file("DCIM/same.jpg", jpeg(i));
      if (i === 1) chat.file("only-one.jpg", jpeg(3));
      root.file("chat" + i + ".zip", await chat.generateAsync({ type: "uint8array" }));
    }),
  );
  root.file("spare.jpg", jpeg(9));
  await state().importFile(await archive(root));
  expect(state().conversations).toHaveLength(2);
  const [first, second] = state().conversations;
  await Promise.all(
    [first, second].map(async (doc) => {
      const n = doc.importSummary.sourceFilePath.startsWith("chat1.") ? 1 : 2;
      const ref = doc.messages[0].attachments[0];
      expect(ref.originalPath).toBe("chat" + n + ".zip//DCIM/same.jpg");
      const entry = state().entriesById.get(ref.entryId!)!;
      const original = await registry.getBlob(entry);
      expect(new Uint8Array(await original!.arrayBuffer())).toEqual(jpeg(n));
      expect(doc.messages[2].attachments[0].status).toBe(n === 1 ? "matched" : "missing");
      const foreign = (doc === first ? second : first).messages[0].attachments[0].entryId!;
      expect(await state().linkAttachment(doc.id, ref.id, { entryId: foreign })).toBe(false);
    }),
  );
  expect(state().unmatchedMedia.map((e) => e.name)).toEqual(["spare.jpg"]);
  expect(state().archives[0].report?.media).toMatchObject({ linked: 3, usedFiles: 3, unreferenced: 1, referencedMissing: 1 });
});

test("real ZIP resolves explicit paths and leaves equal-size alternatives pending across both chats", async () => {
  const root = new JSZip()
    .file("First.txt", txt("same.jpg (file attached)"))
    .file("Second.txt", txt("a/same.jpg (file attached)"))
    .file("a/same.jpg", jpeg(1))
    .file("b/same.jpg", jpeg(2));
  await state().importFile(await archive(root));
  const doc = state().conversations.find((d) => d.importSummary.sourceFilePath === "First.txt")!;
  const other = state().conversations.find((d) => d !== doc)!;
  const a = doc.messages[0].attachments[0];
  expect(other.messages[0].attachments[0]).toMatchObject({ linkMethod: "path", originalPath: "a/same.jpg" });
  expect(a).toMatchObject({ status: "ambiguous" });
  expect(state().unmatchedMedia).toHaveLength(0);
  const id = a.candidateEntryIds!.find((candidate) => state().entriesById.get(candidate)!.path === "b/same.jpg")!;
  const find = () => state().conversations.find((d) => d.id === doc.id)!;
  expect(await state().linkAttachment(doc.id, a.id, { entryId: id })).toBe(true);
  expect(find().messages[0].body).toBe("Private caption");
  expect(sourceReview(find())).toBe(sourceReview(doc));
  expect(state().archives[0].report?.media).toMatchObject({ usedFiles: 2, pendingFiles: 0, linkedByUser: 1 });
  expect(toTxt(find(), find().messages)).toContain("Linked by you");
  expect(toCsv(find(), find().messages)).toContain("Linked by you");
  expect((await toHtml(find(), find().messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false })).html).toContain(
    "Linked by you",
  );
  expect(JSON.parse(toJson(find(), find().messages)).messages[0].attachments[0]).toMatchObject({
    linkMethod: "manual",
    userLinked: true,
  });
  expect(await state().linkAttachment(doc.id, a.id, { undo: true })).toBe(true);
  expect(find().messages[0].attachments[0]).toEqual(a);
  expect(state().archives[0].report?.media).toMatchObject({ usedFiles: 1, pendingFiles: 1, unreferenced: 0 });
});

test("link an omitted item from a device, keep original text through date correction, then release it", async () => {
  const raw = txt("<Media omitted>");
  await state().importFile(new File([raw], "chat.txt"));
  const current = () => state().conversations[0];
  const doc = current(),
    a = doc.messages[0].attachments[0];
  const localFile = new File(["%PDF-1.5\n%%EOF"], "private-plan.pdf");
  expect(await state().linkAttachment(doc.id, a.id, { file: localFile })).toBe(true);
  const linked = current().messages[0].attachments[0];
  expect(linked).toMatchObject({
    source: "omitted-marker",
    filename: "",
    linkMethod: "external",
    status: "unsupported",
    linkedFilename: localFile.name,
  });
  expect(current().importSummary).toMatchObject({ attachmentsLinked: 1, attachmentsOmitted: 0, attachmentsUnsupported: 1 });
  expect(toTxt(current(), current().messages)).toContain("File added by you");
  const entry = state().entriesById.get(linked.entryId!)!;
  expect(await (await registry.getBlob(entry))!.text()).toBe(await localFile.text());
  const redacted = redactDocument(current(), { ...EMPTY_RULES, attachmentIds: [a.id] }).doc;
  expect(toJson(redacted, redacted.messages)).not.toContain(localFile.name);
  expect(redacted.messages[0].attachments[0].entryId).toBeUndefined();
  const hits = () =>
    searchIndex(state().indexes[doc.id], current().messages, { ...EMPTY_FILTERS, query: "private-plan", searchFilenames: true })
      .hits;
  expect(hits()).toHaveLength(1);
  state().setOverride(doc.sourceArchiveId!, doc.importSummary.sourceFilePath, { dateOrder: "DD/MM/YYYY" });
  await state().reparse();
  expect(current().messages[0].attachments[0]).toEqual(linked);
  expect(current().importSummary.attachmentsLinked).toBe(1);
  expect(sourceReview(current())?.lines.join("\n")).toBe(raw);
  expect(await state().linkAttachment(doc.id, a.id, { undo: true })).toBe(true);
  expect(current().messages[0].type).toBe(doc.messages[0].type);
  expect(current().messages[0].attachments[0].status).toBe("omitted");
  expect(await registry.getBlob(entry)).toBeNull();
  expect(state().entriesById.has(entry.id)).toBe(false);
  expect(hits()).toHaveLength(0);
});

test("schema 2 omission migrates without rewriting the original document", async () => {
  await state().importFile(new File([txt("<Media omitted>")], "chat.txt"));
  const original = structuredClone(state().conversations[0]);
  original.schemaVersion = 2;
  original.messages[0].attachments[0].status = "missing";
  original.importSummary.attachmentsMissing = 1;
  const next = migrateChatDocument(original);
  expect(next.schemaVersion).toBe(3);
  expect(next.importSummary).toMatchObject({ attachmentsOmitted: 1, attachmentsMissing: 0 });
  expect(next.messages[0].attachments[0].status).toBe("omitted");
  expect(original.messages[0].attachments[0].status).toBe("missing");
});

test("recognizes additional file headers and preserves a Windows-style explicit reference", () => {
  for (const [header, mime] of [
    ["....ftypheic", "image/heic"],
    ["....ftypM4A ", "audio/mp4"],
    ["#!AMR\n", "audio/amr"],
    ["BEGIN:VCARD", "text/vcard"],
  ]) {
    expect(detectSignature(new TextEncoder().encode(header)).mime).toBe(mime);
  }
  expect(extractAttachments("Fotos\\one.jpg (file attached)").attachments[0].filename).toBe("Fotos\\one.jpg");
});

test("preview leases share extraction, bound concurrency, cancel pending items and release every URL", async () => {
  const r = new ResourceRegistry();
  const files = Array.from({ length: 10 }, (_, i) => file("e" + i, "", i + ".jpg"));
  r.registerLoose(new Map(files.map((e) => [e.id, new File([jpeg(1)], e.name)])));
  let active = 0,
    peak = 0;
  const read = r.getBlob.bind(r);
  const spy = vi.spyOn(r, "getBlob").mockImplementation(async (e) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return read(e);
  });
  const leases = files.map((e) => r.acquire(e, "image"));
  const again = r.acquire(files[0], "image");
  leases[5].release();
  const urls = await Promise.all(leases.map((l) => l.ready));
  expect(urls[5]).toBeNull();
  expect(await again.ready).toBe(urls[0]);
  expect(spy).toHaveBeenCalledTimes(9);
  expect(peak).toBe(2);
  for (const l of leases) l.release();
  expect(r.stats.objectUrls).toBe(1);
  again.release();
  again.release();
  expect(r.stats).toMatchObject({ objectUrls: 0, bytesHeld: 0 });
  const pending = r.acquire(files[0]);
  r.revokeAll();
  expect(await pending.ready).toBeNull();
  pending.release();
  expect(r.stats).toMatchObject({ objectUrls: 0, bytesHeld: 0 });
});

test("unrelated text cannot take ownership of a media directory", async () => {
  const zip = new JSZip()
    .file("_chat.txt", txt("one.jpg (file attached)"))
    .file("Camera/notes.txt", "Unrelated note")
    .file("Camera/one.jpg", jpeg(1));
  await state().importFile(await archive(zip));
  expect(state().conversations).toHaveLength(1);
  expect(state().conversations[0].messages[0].attachments[0].originalPath).toBe("Camera/one.jpg");
});

test("companion replacement removes manual bytes, obsolete choices and active previews", async () => {
  await state().importFile(new File([txt("photo.jpg (file attached)")], "chat.txt"));
  const doc = state().conversations[0],
    a = doc.messages[0].attachments[0];
  expect(await state().linkAttachment(doc.id, a.id, { file: new File([jpeg(1)], "other.jpg") })).toBe(true);
  const linked = state().conversations[0].messages[0].attachments[0];
  const old = state().entriesById.get(linked.entryId!)!;
  const lease = registry.acquire(old);
  expect(await lease.ready).toBeTruthy();
  await state().attachCompanions(doc.sourceArchiveId!, [new File([jpeg(2)], "photo.jpg")]);
  expect(state().conversations[0].messages[0].attachments[0]).toMatchObject({
    linkMethod: "filename",
    linkedFilename: "photo.jpg",
  });
  expect(state().entriesById.has(old.id)).toBe(false);
  expect(await registry.getBlob(old)).toBeNull();
  expect(registry.stats.objectUrls).toBe(0);
  lease.release();
});

test("a rejected file or stale codec failure leaves the current link undisturbed", async () => {
  await state().importFile(new File([txt("<Media omitted>")], "chat.txt"));
  const doc = state().conversations[0],
    a = doc.messages[0].attachments[0];
  expect(await state().linkAttachment(doc.id, a.id, { file: new File([jpeg(1)], "picture.jpg") })).toBe(true);
  const first = state().conversations[0];
  expect(await state().linkAttachment(doc.id, a.id, { file: new File([], "empty.jpg") })).toBe(false);
  expect(await state().linkAttachment(doc.id, a.id, { failed: "different-file" })).toBe(false);
  expect(state().conversations[0]).toBe(first);
});
