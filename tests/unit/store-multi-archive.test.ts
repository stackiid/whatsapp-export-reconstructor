import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { useApp } from "@/store";
import { registry } from "@/core/resources";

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
