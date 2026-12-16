import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { useApp } from "@/store";
import { inspectArchive, readEntry } from "@/core/archive";
import { MAX_HASH_BYTES } from "@/core/integrity";
import { runImport, STAGE_ORDER } from "@/core/pipeline";
import { registry } from "@/core/resources";
import { loadArchive, loadState, saveArchive } from "@/core/storage";
import { DEFAULT_LIMITS, type StageState } from "@/core/types";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { installFakeIndexedDb, type FakeIdb } from "../helpers/fakeIndexedDb";

const state = () => useApp.getState();
const txt = (text = ANDROID_GROUP_SAMPLE, name = "My conversation.txt") => new File([text], name, { type: "text/plain" });
const photoName = "IMG-20240512-WA0001.jpg";
const photo = () => new File([new Uint8Array(fakeJpeg(1024))], photoName);
async function zip(text = ANDROID_GROUP_SAMPLE) {
  const data = new JSZip();
  data.file("Trip _chat.txt", text);
  data.file(photoName, fakeJpeg(1024));
  return new File([new Uint8Array(await data.generateAsync({ type: "uint8array" }))], "Trip.zip");
}

let db: FakeIdb;
beforeEach(async () => {
  db = installFakeIndexedDb();
  await state().clearSession({ alsoClearStorage: true });
  state().setLimits(DEFAULT_LIMITS);
});
afterEach(async () => {
  vi.restoreAllMocks();
  db.failWrites(null);
  await state().clearSession({ alsoClearStorage: true });
  db.uninstall();
});

describe("direct WhatsApp transcripts", () => {
  it("recognizes renamed Android and iOS text files and rejects unrelated text even under a conventional filename", async () => {
    await state().importFiles([txt(), txt("unrelated notes", "_chat.txt"), txt(IOS_DIRECT_SAMPLE, "Notes.TXT")]);
    expect(state().archives.map((row) => row.status)).toEqual(["imported", "failed", "imported"]);
    expect(state().archives[1].failure?.hint).toContain("Export chat");
    expect(state().conversations.map((doc) => doc.messages.length)).toEqual([9, 5]);
    expect(state().inventory?.validZip).toBe(false);
    expect(await loadArchive()).toBeNull();
  });

  it("keeps two equal names and sizes with different bytes, skips a true duplicate and retains scoped timings", async () => {
    const a = txt();
    const b = txt(ANDROID_GROUP_SAMPLE.replace("Morning", "Evening"));
    expect(a.size).toBe(b.size);
    await state().importFiles([a, b, txt(ANDROID_GROUP_SAMPLE, "renamed.txt")]);
    expect(state().archives.map((row) => row.status)).toEqual(["imported", "imported", "duplicate"]);
    expect(state().aggregateTotals).toMatchObject({ archiveCount: 2, conversationCount: 2 });
    expect(Object.keys(state().timingsByArchive)).toHaveLength(2);
    expect(state().archives[0].stages?.every((s) => s.status === "done")).toBe(true);
    expect(state().archives[0].id).not.toBe(state().archives[1].id);
  });

  it("associates companions only with the chosen source, retains them on reparse and releases them on removal", async () => {
    await state().importFiles([txt(), txt(ANDROID_GROUP_SAMPLE.replace("Morning", "Evening"), "B.txt")]);
    const [a, b] = state().archives;
    const item = photo();
    await state().attachCompanions(a.id, [item]);
    await state().reparse();
    const doc = (id: string) => state().conversations.find((d) => d.sourceArchiveId === id)!;
    expect(doc(a.id).importSummary.attachmentsMatched).toBe(1);
    expect(doc(b.id).importSummary.attachmentsMatched).toBe(0);
    const entry = state().inventoriesByArchive[a.id].mediaEntries[0];
    expect(await (await registry.getBlob(entry))!.arrayBuffer()).toEqual(await item.arrayBuffer());
    await state().removeArchive(a.id);
    expect(await registry.getBlob(entry)).toBeNull();
    expect(state().companionsByArchive[a.id]).toBeUndefined();
    expect(state().conversations[0].sourceArchiveId).toBe(b.id);
  });

  it("preserves ambiguous same-name media and rejects an unrelated companion without replacing the active transcript", async () => {
    await state().importFiles([txt()], { companions: [photo(), photo()] });
    const id = state().activeArchiveId!;
    expect(state().conversations[0].importSummary.attachmentsAmbiguous).toBe(1);
    const original = state().inventory;
    await state().attachCompanions(id, [txt()]);
    expect(state().inventory).toBe(original);
    expect(state().archives.at(-1)?.status).toBe("failed");
  });
});

describe("bounded work and cancellation", () => {
  it("enforces caps before reading, including the separate TXT and companion limits", async () => {
    const file = await zip();
    const source = txt();
    const firstRead = vi.spyOn(file, "arrayBuffer");
    const secondRead = vi.spyOn(source, "arrayBuffer");
    state().setLimits({ maxArchiveBytes: 4, maxTextBytes: 8 });
    await state().importFiles([file, source]);
    expect(state().archives.map((a) => a.failure?.code)).toEqual(["too-large", "too-large"]);
    state().setLimits({ ...DEFAULT_LIMITS, maxTotalUncompressedBytes: source.size + 4 });
    await state().importFiles([source], { companions: [photo()] });
    expect(state().failure?.code).toBe("too-large");
    expect(firstRead).not.toHaveBeenCalled();
    expect(secondRead).not.toHaveBeenCalled();
    expect(MAX_HASH_BYTES).toBe(64 * 1024 * 1024);
  });

  it("uses one full read per file even if hashing is unavailable", async () => {
    const a = await zip();
    const b = txt();
    const reads = [vi.spyOn(a, "arrayBuffer"), vi.spyOn(b, "arrayBuffer")];
    vi.spyOn(crypto.subtle, "digest").mockRejectedValue(new Error("Digest unavailable"));
    await state().importFiles([a, b]);
    expect(reads.map((r) => r.mock.calls.length)).toEqual([1, 1]);
    expect(state().archives.map((row) => row.status)).toEqual(["imported", "imported"]);
    expect(state().archives.every((row) => row.sha256 === undefined)).toBe(true);
  });

  it("counts nested containers and their contents against one shared expanded limit", async () => {
    const inner = await zip();
    const outer = new JSZip();
    outer.file("inside.zip", await inner.arrayBuffer());
    const file = new File([new Uint8Array(await outer.generateAsync({ type: "uint8array" }))], "outer.zip");
    const { inventory } = await inspectArchive(file, { limits: { ...DEFAULT_LIMITS, maxTotalUncompressedBytes: inner.size + 2 } });
    expect(inventory.nestedArchives).toHaveLength(1);
    expect(inventory.textEntries).toHaveLength(0);
    expect(inventory.mediaEntries).toHaveLength(0);
    expect(inventory.rejectedEntries).toHaveLength(2);
    expect(inventory.totalUncompressedBytes).toBeGreaterThan(inner.size);
    const rejected = inventory.rejectedEntries[1];
    expect(await registry.getBlob(rejected)).toBeNull();
  });

  it("stops a real streamed read at its byte budget and supports mid-stream cancellation", async () => {
    const source = new JSZip();
    source.file("data.txt", "sample ".repeat(20_000));
    const data = await JSZip.loadAsync(await source.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
    const entry = data.file("data.txt")!;
    await expect(readEntry(entry, 20_000)).rejects.toMatchObject({ code: "decompression-limit" });
    let calls = 0;
    await expect(readEntry(entry, 150_000, { shouldCancel: () => ++calls > 2 })).rejects.toMatchObject({ code: "cancelled" });
  });

  it("uses indeterminate totals for nested progress and keeps all percentages bounded", async () => {
    const stages: StageState[] = [];
    await runImport({ file: await zip(), onStage: (s) => stages.push(s) });
    expect(stages.filter((s) => s.id === "inspecting" && s.status === "active").every((s) => s.progress === null)).toBe(true);
    expect(stages.every((s) => s.progress === null || (s.progress >= 0 && s.progress <= 1))).toBe(true);
  });

  it.each(STAGE_ORDER)("cancels during %s, keeps completed and following files, then retries only the stopped file", async (id) => {
    const file = await zip();
    const unsubscribe = useApp.subscribe((s) => {
      if (s.batch?.index === 1 && !s.cancelRequested && s.stages.some((stage) => stage.id === id && stage.status === "active")) s.cancelImport();
    });
    try {
      await state().importFiles([txt(), file, txt(IOS_DIRECT_SAMPLE, "end.txt")]);
    } finally {
      unsubscribe();
    }
    expect(state().archives.map((row) => row.status)).toEqual(["imported", "cancelled", "imported"]);
    expect(registry.stats.containers).toBe(0);
    expect(state().aggregateTotals.archiveCount).toBe(2);
    await state().retryImport(state().archives[1].id);
    expect(state().archives.map((row) => row.status)).toEqual(["imported", "imported", "imported"]);
    expect(registry.stats.containers).toBe(1);
    expect(state().aggregateTotals.conversationCount).toBe(3);
  });

  it("retries a previously oversized file after a limit adjustment without clearing a success", async () => {
    state().setLimits({ maxArchiveBytes: 1 });
    await state().importFiles([txt(), await zip()]);
    const original = state().conversations[0];
    state().setLimits(DEFAULT_LIMITS);
    await state().retryImport(state().archives[1].id);
    expect(state().conversations[0]).toBe(original);
    expect(state().conversations).toHaveLength(2);
  });
});

describe("explicit single-source storage", () => {
  it("stores just the TXT, its marks and opt-in searches, never the separate media", async () => {
    await state().importFiles([txt()], { companions: [photo()] });
    const doc = state().conversations[0];
    state().toggleMarkOn("bookmark", doc.messages[1].id);
    state().setRememberSearches(true);
    state().recordSearch("meeting");
    expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
    expect(Object.keys((await loadState("marks")) as object)).toEqual([doc.id]);
    expect(await loadState("search-history")).toEqual(["meeting"]);
    expect((await loadArchive())?.file.name).toBe("My conversation.txt");
    await state().clearSession({ alsoClearStorage: false });
    expect(await state().restoreStored()).toBe(true);
    expect(state().inventory?.mediaEntries).toHaveLength(0);
    expect(state().conversations[0].importSummary.attachmentsMatched).toBe(0);
    expect(state().marks[doc.id]?.bookmarks).toContain(doc.messages[1].id);
  });

  it("requires replacement confirmation and preserves the first saved copy on quota failure", async () => {
    await state().importFiles([txt(), await zip()]);
    const [a, b] = state().archives;
    expect(await state().saveOnDevice(a.id)).toBe(true);
    state().setActiveConversation(b.conversationIds[0]);
    expect(await state().saveOnDevice(b.id)).toBe(false);
    db.failWrites("QuotaExceededError");
    expect(await state().saveOnDevice(b.id, a.id)).toBe(false);
    expect(state().storageNote).toMatch(/quota/i);
    expect((await loadArchive())?.archiveId).toBe(a.id);
    db.failWrites(null);
    expect(await state().saveOnDevice(b.id, a.id)).toBe(true);
    expect((await loadArchive())?.archiveId).toBe(b.id);
    expect(state().conversations).toHaveLength(2);
  });

  it("cannot replace another tab’s changed saved copy with a stale confirmation", async () => {
    await state().importFiles([txt(), await zip()]);
    const [a, b] = state().archives;
    await state().saveOnDevice(a.id);
    await saveArchive(txt(), "external-change");
    expect(await state().saveOnDevice(b.id, a.id)).toBe(false);
    expect((await loadArchive())?.archiveId).toBe("external-change");
  });

  it("keeps memory and saved state when deletion fails and fully resets on successful clear", async () => {
    await state().importFile(txt());
    const id = state().activeArchiveId!;
    await state().saveOnDevice(id);
    state().setRememberSearches(true);
    db.failWrites("QuotaExceededError");
    await state().removeArchive(id);
    expect(state().activeArchiveId).toBe(id);
    await state().clearSession({ alsoClearStorage: true });
    expect(state().conversations).toHaveLength(1);
    expect((await loadArchive())?.archiveId).toBe(id);
    db.failWrites(null);
    await state().clearSession({ alsoClearStorage: true });
    expect(await loadState("storage-mode")).toBeUndefined();
    expect(await loadArchive()).toBeNull();
    expect(state().rememberSearches).toBe(false);
    expect(state().storageMode).toBe("memory");
    expect(state().archives).toHaveLength(0);
  });
});
