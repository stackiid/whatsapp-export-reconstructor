import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { useApp } from "@/store";
import { registry } from "@/core/resources";
import { installFakeIndexedDb } from "../helpers/fakeIndexedDb";
import { loadArchive } from "@/core/storage";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

async function zipOf(chatName: string, text: string, jpeg = true): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(chatName, text);
  if (jpeg) zip.file("IMG-20240512-WA0001.jpg", fakeJpeg());
  return zip.generateAsync({ type: "uint8array" });
}

const state = () => useApp.getState();

describe("multi-archive session store", () => {
  it("imports several archives, skips an identical duplicate, and records a failure without aborting", async () => {
    await state().clearSession();
    const a = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
    const b = await zipOf("WhatsApp Chat with Dana Reyes.txt", IOS_DIRECT_SAMPLE);
    const bad = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    await state().importFiles([asFile(a, "a.zip"), asFile(a, "a-copy.zip"), asFile(bad, "bad.zip"), asFile(b, "b.zip")]);

    const s = state();
    expect(s.importing).toBe(false);
    expect(s.batch).toBe(null);
    expect(s.archives.map((r) => `${r.fileName}:${r.status}`)).toEqual(["a.zip:imported", "a-copy.zip:duplicate", "bad.zip:failed", "b.zip:imported"]);
    expect(s.archives[1].duplicateOf).toBe("a.zip");
    expect(s.archives[2].failure!.code).toBe("not-a-zip");
    expect(s.archives[2].report!.status).toBe("failed");
    expect(s.conversations).toHaveLength(2);
    expect(s.screen).toBe("library");
    expect(Object.keys(s.indexes)).toHaveLength(2);
    expect(s.files).toHaveLength(2);
    expect(s.archives[0].report!.archive.sha256).toBe(s.archives[0].sha256);
  });

  it("appends a new archive to an existing session and refuses a repeat of it", async () => {
    const c = await zipOf("Other _chat.txt", ANDROID_GROUP_SAMPLE.replace("Morning", "Evening"), false);
    await state().importFiles([asFile(c, "c.zip")], { append: true });
    expect(state().conversations).toHaveLength(3);
    await state().importFiles([asFile(c, "c-again.zip")], { append: true });
    expect(state().conversations).toHaveLength(3);
    expect(state().archives[state().archives.length - 1].status).toBe("duplicate");
  });

  it("removes one archive and releases only its resources", async () => {
    const before = state().conversations.length;
    const target = state().archives.find((r) => r.fileName === "b.zip")!;
    const survivor = state().archives.find((r) => r.fileName === "a.zip")!;
    state().removeArchive(target.id);
    const s = state();
    expect(s.conversations).toHaveLength(before - 1);
    expect(s.archives.some((r) => r.id === target.id)).toBe(false);
    expect(s.entriesById.size > 0).toBe(true);
    for (const id of target.entryIds) expect(s.entriesById.has(id)).toBe(false);
    for (const id of survivor.entryIds) expect(s.entriesById.has(id)).toBe(true);
    for (const convId of target.conversationIds) expect(s.indexes[convId]).toBeUndefined();
    const jpg = [...s.entriesById.values()].find((e) => e.archiveId === survivor.id && e.name.endsWith(".jpg"))!;
    expect((await registry.getBlob(jpg)) !== null).toBe(true);
  });


  it("keeps inventory, timings, files, and persistence scoped to stable archive identity", async () => {
    const idb = installFakeIndexedDb();
    try {
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("indexeddb");
      const firstBytes = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE, true);
      const secondBytes = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE.replace("Morning", "Evening"), true);
      expect(secondBytes.byteLength).toBe(firstBytes.byteLength);
      const firstFile = asFile(firstBytes, "same.zip");
      const secondFile = asFile(secondBytes, "same.zip");
      expect(firstFile.size).toBe(secondFile.size);

      await state().importFiles([firstFile]);
      expect(await loadArchive()).toBeNull();
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      const firstArchive = state().archives.find((archive) => archive.status === "imported")!;
      expect((await loadArchive())?.archiveId).toBe(firstArchive.id);
      await state().importFiles([secondFile], { append: true });
      const secondArchive = state().archives.find((archive) => archive.status === "imported" && archive.id !== firstArchive.id)!;
      expect(secondArchive).toBeDefined();
      expect(firstArchive.id).not.toBe(secondArchive.id);
      expect(state().fileByArchive[firstArchive.id]).toBe(firstFile);
      expect(state().fileByArchive[secondArchive.id]).toBe(secondFile);
      expect(state().inventoriesByArchive[firstArchive.id].archiveId).toBe(firstArchive.id);
      expect(state().inventoriesByArchive[secondArchive.id].archiveId).toBe(secondArchive.id);
      state().setOverride(firstArchive.id, "Trip _chat.txt", { dateOrder: "DD/MM/YYYY" });
      state().setOverride(secondArchive.id, "Trip _chat.txt", { dateOrder: "MM/DD/YYYY" });
      expect(state().overrides[`${firstArchive.id}::Trip _chat.txt`].dateOrder).toBe("DD/MM/YYYY");
      expect(state().overrides[`${secondArchive.id}::Trip _chat.txt`].dateOrder).toBe("MM/DD/YYYY");

      const secondConversation = state().conversations.find((doc) => doc.sourceArchiveId === secondArchive.id)!;
      state().setActiveConversation(secondConversation.id);
      expect(state().activeArchiveId).toBe(secondArchive.id);
      expect(state().inventory?.archiveId).toBe(secondArchive.id);
      expect(state().timings).toEqual(state().timingsByArchive[secondArchive.id]);
      expect(state().aggregateTotals.archiveCount).toBe(2);
      expect(state().aggregateTotals.conversationCount).toBe(2);
      expect((await loadArchive())?.archiveId).toBe(firstArchive.id);

      const firstConversation = state().conversations.find((doc) => doc.sourceArchiveId === firstArchive.id)!;
      state().setActiveConversation(firstConversation.id);
      expect((await loadArchive())?.archiveId).toBe(firstArchive.id);
      await state().removeArchive(firstArchive.id);
      expect(state().archives.some((archive) => archive.id === firstArchive.id)).toBe(false);
      expect(state().fileByArchive[secondArchive.id]).toBe(secondFile);
      expect(state().files).toEqual([secondFile]);
      expect(state().inventory?.archiveId).toBe(secondArchive.id);
      expect(state().overrides[`${firstArchive.id}::Trip _chat.txt`]).toBeUndefined();
      expect(state().overrides[`${secondArchive.id}::Trip _chat.txt`].dateOrder).toBe("MM/DD/YYYY");
      expect(state().aggregateTotals.archiveCount).toBe(1);
      await state().importFiles([firstFile], { append: true });
      expect(state().archives.some((archive) => archive.id === firstArchive.id && archive.status === "imported")).toBe(true);
      expect(state().overrides[`${firstArchive.id}::Trip _chat.txt`]).toBeUndefined();
      expect(await loadArchive()).toBe(null);
      expect(await state().restoreStored()).toBe(false);
    } finally {
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("memory");
      idb.uninstall();
    }
  });

  it("removing an appended in-memory archive leaves the selected persisted archive intact", async () => {
    const idb = installFakeIndexedDb();
    try {
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("indexeddb");
      const firstBytes = await zipOf("First _chat.txt", ANDROID_GROUP_SAMPLE, false);
      const secondBytes = await zipOf("Second _chat.txt", IOS_DIRECT_SAMPLE, false);
      await state().importFiles([asFile(firstBytes, "first.zip")]);
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      const first = state().archives.find((archive) => archive.status === "imported")!;
      await state().importFiles([asFile(secondBytes, "second.zip")], { append: true });
      const second = state().archives.find((archive) => archive.status === "imported" && archive.id !== first.id)!;
      expect((await loadArchive())?.archiveId).toBe(first.id);
      await state().removeArchive(second.id);
      expect(state().archives.some((archive) => archive.id === first.id)).toBe(true);
      expect((await loadArchive())?.archiveId).toBe(first.id);
      expect(state().persistedArchiveId).toBe(first.id);
    } finally {
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("memory");
      idb.uninstall();
    }
  });

  it("re-parses archives with the same internal path using archive-scoped overrides", async () => {
    await state().clearSession();
    const firstBytes = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE, false);
    const secondBytes = await zipOf("Trip _chat.txt", IOS_DIRECT_SAMPLE, false);
    await state().importFiles([asFile(firstBytes, "first.zip")]);
    await state().importFiles([asFile(secondBytes, "second.zip")], { append: true });
    const first = state().archives.find((archive) => archive.status === "imported")!;
    const second = state().archives.find((archive) => archive.status === "imported" && archive.id !== first.id)!;
    state().setOverride(first.id, "Trip _chat.txt", { dateOrder: "DD/MM/YYYY" });
    state().setOverride(second.id, "Trip _chat.txt", { dateOrder: "MM/DD/YYYY" });

    await state().reparse();
    const firstDoc = state().conversations.find((doc) => doc.sourceArchiveId === first.id)!;
    const secondDoc = state().conversations.find((doc) => doc.sourceArchiveId === second.id)!;
    expect(firstDoc.detection.dateOrder).toBe("DD/MM/YYYY");
    expect(secondDoc.detection.dateOrder).toBe("MM/DD/YYYY");
    expect(state().inventoriesByArchive[first.id].archiveId).toBe(first.id);
    expect(state().inventoriesByArchive[second.id].archiveId).toBe(second.id);
    await state().clearSession();
  });

  it("keeps the persisted identity truthful when IndexedDB deletion fails", async () => {
    const idb = installFakeIndexedDb();
    try {
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("indexeddb");
      const firstBytes = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE, false);
      const secondBytes = await zipOf("Other _chat.txt", IOS_DIRECT_SAMPLE, false);
      await state().importFiles([asFile(firstBytes, "persisted.zip")]);
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      const persisted = state().archives.find((archive) => archive.status === "imported")!;
      await state().importFiles([asFile(secondBytes, "memory.zip")], { append: true });
      idb.failWrites("QuotaExceededError");
      await state().removeArchive(persisted.id);
      expect(state().archives.some((archive) => archive.id === persisted.id)).toBe(true);
      expect(state().fileByArchive[persisted.id]).toBeDefined();
      expect(state().persistedArchiveId).toBe(persisted.id);
      expect(state().storageNote).toMatch(/Could not remove the stored archive/);
      expect((await loadArchive())?.archiveId).toBe(persisted.id);
    } finally {
      idb.failWrites(null);
      await state().clearSession({ alsoClearStorage: true });
      await state().setStorageMode("memory");
      idb.uninstall();
    }
  });

  it("clearing the session empties everything and releases containers", async () => {
    await state().clearSession();
    const s = state();
    expect(s.archives).toHaveLength(0);
    expect(s.conversations).toHaveLength(0);
    expect(s.files).toHaveLength(0);
    expect(registry.stats.containers).toBe(0);
    expect(s.screen).toBe("landing");
  });

  it("a single failing file keeps the failure card state", async () => {
    await state().importFiles([asFile(new Uint8Array([9, 9, 9, 9]), "junk.zip")]);
    const s = state();
    expect(s.conversations).toHaveLength(0);
    expect(s.failure!.code).toBe("not-a-zip");
    expect(s.importing).toBe(false);
    expect(s.screen).toBe("importing");
    await state().clearSession();
  });

  it("cancellation before work starts marks the file cancelled and imports nothing", async () => {
    const a = await zipOf("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
    const run = state().importFiles([asFile(a, "slow.zip")]);
    state().cancelImport();
    await run;
    const s = state();
    expect(s.importing).toBe(false);
    expect(s.archives.map((r) => r.status)).toEqual(["cancelled"]);
    expect(s.conversations).toHaveLength(0);
    expect(s.failure!.code).toBe("cancelled");
    expect(registry.stats.containers).toBe(0);
    await state().clearSession();
  });
});
