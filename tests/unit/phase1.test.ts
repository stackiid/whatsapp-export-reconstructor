import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { inspectArchive, findDuplicateContent } from "@/core/archive";
import { sha256OfBlob, sha256OfBytes, MAX_HASH_BYTES } from "@/core/integrity";
import { archiveIdFor, runImport, toFailure } from "@/core/pipeline";
import { registry } from "@/core/resources";
import { listAdapters, registerAdapter, selectAdapter, unregisterAdapter } from "@/core/adapters/registry";
import { whatsappAdapter } from "@/core/adapters/whatsapp";
import type { PlatformAdapter } from "@/core/adapters/contracts";
import { UnsupportedSchemaError, migrateChatDocument } from "@/core/domain";
import { buildFailureReport, buildHealthReport, healthReportFileName, healthReportToJson, healthReportToText } from "@/core/health";
import { DEFAULT_LIMITS, type ArchiveEntry } from "@/core/types";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

async function chatZip(opts: { extra?: Record<string, Uint8Array | string>; jpegBytes?: Uint8Array } = {}) {
  const zip = new JSZip();
  zip.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
  zip.file("IMG-20240512-WA0001.jpg", opts.jpegBytes ?? fakeJpeg());
  for (const [name, data] of Object.entries(opts.extra ?? {})) zip.file(name, data);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/* ------------------------------------------------------------- integrity */

describe("SHA-256 integrity", () => {
  it("matches published test vectors", async () => {
    expect(await sha256OfBytes(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await sha256OfBytes(new Uint8Array(0))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("hashes a Blob and never throws for unusable input", async () => {
    const ok = await sha256OfBlob(new Blob(["abc"]));
    expect(ok.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const huge = await sha256OfBlob({ size: MAX_HASH_BYTES + 1 } as unknown as Blob);
    expect(huge.sha256).toBeUndefined();
    expect(huge.unavailableReason).toMatch(/hashing limit/);
  });

  it("reports a reason when Web Crypto is unavailable", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
    try {
      const out = await sha256OfBlob(new Blob(["abc"]));
      expect(out.sha256).toBeUndefined();
      expect(out.unavailableReason).toMatch(/Web Crypto/);
    } finally {
      if (original) Object.defineProperty(globalThis, "crypto", original);
    }
  });
});

/* ------------------------------------------------------ archive scoping */

describe("archive-scoped identity and duplicate content", () => {
  it("keeps legacy entry ids when no archive id is given and scopes them when one is", async () => {
    const bytes = await chatZip();
    const legacy = await inspectArchive(asFile(bytes, "a.zip"));
    const a = await inspectArchive(asFile(bytes, "a.zip"), { archiveId: "a-one" });
    const b = await inspectArchive(asFile(bytes, "a.zip"), { archiveId: "a-two" });
    const legacyJpg = legacy.inventory.entries.find((e) => e.name.endsWith(".jpg"))!;
    const aJpg = a.inventory.entries.find((e) => e.name.endsWith(".jpg"))!;
    const bJpg = b.inventory.entries.find((e) => e.name.endsWith(".jpg"))!;
    expect(legacyJpg.archiveId).toBeUndefined();
    expect(aJpg.archiveId).toBe("a-one");
    expect(aJpg.id).not.toBe(bJpg.id);
    expect(aJpg.id).not.toBe(legacyJpg.id);
  });

  it("groups probable duplicate content by size and CRC-32, ignoring empty files", async () => {
    const same = fakeJpeg();
    const bytes = await chatZip({ extra: { "copy/IMG-copy.jpg": same, "empty1.bin": new Uint8Array(0), "empty2.bin": new Uint8Array(0), "other.jpg": new Uint8Array([...fakeJpeg(), 1]) } });
    const { inventory } = await inspectArchive(asFile(bytes, "dup.zip"));
    expect(inventory.duplicateContent).toHaveLength(1);
    expect(inventory.duplicateContent[0].paths).toHaveLength(2);
    expect(inventory.duplicateContent[0].paths.some((p) => p.endsWith("IMG-copy.jpg"))).toBe(true);
  });

  it("does not group entries rejected by path safety", () => {
    const mk = (path: string, flags: ArchiveEntry["flags"]): ArchiveEntry => ({
      id: path, path, name: path, extension: "txt", depth: 0, containerPath: "", kind: "text",
      signatureVerified: false, compressedSize: 1, uncompressedSize: 10, crc32: 7, flags,
    });
    expect(findDuplicateContent([mk("a", []), mk("../b", ["path-traversal"])])).toHaveLength(0);
    expect(findDuplicateContent([mk("a", []), mk("b", [])])).toHaveLength(1);
  });
});

/* ------------------------------------------------------- safety limits */

describe("archive safety limits (additional)", () => {
  it("reports a corrupt archive with a clear code", async () => {
    const garbage = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]);
    await expect(inspectArchive(asFile(garbage, "bad.zip"))).rejects.toMatchObject({ code: "corrupt-archive" });
  });

  it("flags a decompression-bomb ratio and does not extract the entry", async () => {
    const bytes = await chatZip({ extra: { "bomb.bin": new Uint8Array(6 * 1024 * 1024) } });
    const { inventory } = await inspectArchive(asFile(bytes, "bomb.zip"));
    const bomb = inventory.entries.find((e) => e.name === "bomb.bin")!;
    expect(bomb.flags).toContain("suspicious-ratio");
    expect(bomb.signatureVerified).toBe(false);
    expect(inventory.violations.join(" ")).toMatch(/decompression bomb/);
  });

  it("flags an entry above the per-file limit", async () => {
    const bytes = await chatZip();
    const { inventory } = await inspectArchive(asFile(bytes, "x.zip"), { limits: { ...DEFAULT_LIMITS, maxEntryUncompressedBytes: 16 } });
    expect(inventory.flags).toContain("oversized-entry");
  });

  it("stops extracting once the total uncompressed limit is exceeded", async () => {
    const bytes = await chatZip();
    const { inventory } = await inspectArchive(asFile(bytes, "x.zip"), { limits: { ...DEFAULT_LIMITS, maxTotalUncompressedBytes: 100 } });
    expect(inventory.flags).toContain("not-extracted");
    expect(inventory.violations.join(" ")).toMatch(/Total uncompressed size/);
  });
});

/* ------------------------------------------------------- import + scope */

describe("runImport with archive identity", () => {
  it("returns archive id, SHA-256 and adapter info; uses a precomputed hash when given", async () => {
    const bytes = await chatZip();
    const file = asFile(bytes, "one.zip");
    const expected = (await sha256OfBlob(file)).sha256!;
    const result = await runImport({ file, onStage: () => {} });
    expect(result.integrity.sha256).toBe(expected);
    expect(result.archiveId).toBe(archiveIdFor(file, expected));
    expect(result.adapter.id).toBe("whatsapp");
    expect(result.conversations[0].id.startsWith("c-")).toBe(true);

    const forced = await runImport({ file, sha256: "f".repeat(64), onStage: () => {} });
    expect(forced.integrity.sha256).toBe("f".repeat(64));
    registry.revokeAll();
  });

  it("keeps two archives with identical paths separate (ids, bytes, release)", async () => {
    const aBytes = await chatZip({ jpegBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]) });
    const bBytes = await chatZip({ jpegBytes: fakeJpeg() });
    const a = await runImport({ file: asFile(aBytes, "a.zip"), onStage: () => {} });
    const b = await runImport({ file: asFile(bBytes, "b.zip"), onStage: () => {} });
    registry.revokeAll();
    // Re-register both as the store does.
    expect(a.archiveId).not.toBe(b.archiveId);
    expect(a.conversations[0].id).not.toBe(b.conversations[0].id);
    const aJpg = a.inventory.entries.find((e) => e.name.endsWith(".jpg"))!;
    const bJpg = b.inventory.entries.find((e) => e.name.endsWith(".jpg"))!;
    expect(aJpg.id).not.toBe(bJpg.id);

    const aZip = await JSZip.loadAsync(aBytes);
    const bZip = await JSZip.loadAsync(bBytes);
    registry.registerContainer("", aZip, a.archiveId);
    registry.registerContainer("", bZip, b.archiveId);
    expect((await registry.getBlob(aJpg))!.size).toBe((await aZip.file("IMG-20240512-WA0001.jpg")!.async("uint8array")).length);
    expect((await registry.getBlob(bJpg))!.size).toBe((await bZip.file("IMG-20240512-WA0001.jpg")!.async("uint8array")).length);

    registry.releaseArchive(a.archiveId, [aJpg.id]);
    expect(await registry.getBlob(aJpg)).toBe(null);
    expect((await registry.getBlob(bJpg)) !== null).toBe(true);
    registry.revokeAll();
    expect(registry.stats.containers).toBe(0);
  });

  it("cancels cleanly between stages with a cancelled error", async () => {
    const file = asFile(await chatZip(), "c.zip");
    for (const threshold of [0, 3, 8]) {
      let calls = 0;
      let caught: unknown;
      try {
        await runImport({ file, onStage: () => {}, shouldCancel: () => (calls += 1) > threshold });
      } catch (err) {
        caught = err;
      }
      expect(caught !== undefined).toBe(true);
      expect(toFailure(caught).code).toBe("cancelled");
    }
    registry.revokeAll();
    expect(registry.stats.containers).toBe(0);
  });

  it("fails with no-conversation-text for an archive without a chat file", async () => {
    const zip = new JSZip();
    zip.file("photo.jpg", fakeJpeg());
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expect(runImport({ file: asFile(bytes, "nochat.zip"), onStage: () => {} })).rejects.toMatchObject({ code: "no-conversation-text" });
    registry.revokeAll();
  });
});

/* ----------------------------------------------------------- adapters */

describe("platform adapter registry", () => {
  const fakeAdapter: PlatformAdapter = {
    id: "test-platform",
    label: "Test",
    version: "0.0.1",
    status: "experimental",
    review: {
      ...Object.fromEntries(
        ["sampleFormatDocumentation", "deterministicDetection", "parserSpecification", "normalizationMapping", "unsupportedFieldBehavior", "privacyReview", "securityReview", "unitFixtures", "regressionTests", "compatibilityReport"].map((k) => [k, { ref: "x", summary: "y" }]),
      ),
      legalAndTermsReview: { ref: "x", summary: "y", reviewedBy: "test", reviewedOn: "2026-01-01" },
    } as unknown as PlatformAdapter["review"],
    scoreTextEntry: (entry) => ({ entry, score: entry.name === "special.json" ? 500 : 0, reasons: [] }),
    sampleRecognition: () => ({ hits: 0, samples: 0 }),
    parse: (input) => whatsappAdapter.parse(input),
  };
  const entry = (name: string): ArchiveEntry => ({
    id: name, path: name, name, extension: name.split(".").pop() ?? "", depth: 0, containerPath: "",
    kind: "text", signatureVerified: true, compressedSize: 10, uncompressedSize: 2000, flags: [],
  });

  it("ships WhatsApp as the only built-in adapter", () => {
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
  });

  it("selects WhatsApp for chat text files and null when nothing matches", () => {
    expect(selectAdapter([entry("Trip _chat.txt")])!.adapter.id).toBe("whatsapp");
    expect(selectAdapter([])).toBe(null);
    expect(selectAdapter([{ ...entry("x.txt"), flags: ["path-traversal"] }])).toBe(null);
  });

  it("lets an independent adapter register, win on score, and be removed without touching WhatsApp", () => {
    registerAdapter(fakeAdapter);
    try {
      expect(() => registerAdapter(fakeAdapter)).toThrow();
      expect(selectAdapter([entry("special.json")])!.adapter.id).toBe("test-platform");
      expect(selectAdapter([entry("Trip _chat.txt")])!.adapter.id).toBe("whatsapp");
    } finally {
      unregisterAdapter("test-platform");
    }
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
    unregisterAdapter("whatsapp");
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
  });
});

/* ------------------------------------------------------------- schema */

describe("schema versioning", () => {
  it("accepts v1 unchanged and rejects unknown versions explicitly", () => {
    const doc = { schemaVersion: 1, id: "c-x" };
    expect(migrateChatDocument(doc) as unknown).toBe(doc);
    expect(() => migrateChatDocument({ schemaVersion: 2 })).toThrow();
    expect(() => migrateChatDocument({})).toThrow();
    expect(new UnsupportedSchemaError(9).message).toMatch(/Unsupported conversation schema version: 9/);
  });
});

/* ------------------------------------------------------------- health */

describe("Archive Health Report", () => {
  it("summarizes a healthy-with-warnings import and contains no message bodies", async () => {
    const file = asFile(await chatZip(), "Trip.zip");
    const result = await runImport({ file, onStage: () => {} });
    registry.revokeAll();
    const report = buildHealthReport(result, new Date("2026-01-02T03:04:05Z"));
    const json = healthReportToJson(report);
    const text = healthReportToText(report);

    expect(report.archive.sha256).toBe(result.integrity.sha256);
    expect(report.inspection!.entryCount).toBe(result.inventory.entries.length);
    expect(report.inspection!.adapter.id).toBe("whatsapp");
    expect(report.generatedAt).toBe("2026-01-02T03:04:05.000Z");
    // The fixture references media that are not in the archive, so findings must be reported.
    expect(report.media.referencedMissing > 0).toBe(true);
    expect(report.status).toBe("warnings");
    expect(report.files.length).toBe(result.inventory.entries.length);
    expect(report.files.every((f) => f.extraction === "extractable")).toBe(true);
    for (const body of ["Meet at 12:30 tomorrow", "This is a second line of the same message", "Morning"]) {
      expect(json).not.toContain(body);
      expect(text).not.toContain(body);
    }
    expect(text).toContain("SHA-256:");
    expect(text).toContain("Status: WARNINGS");
  });

  it("marks safety problems and blocked files", async () => {
    const zip = new JSZip();
    zip.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
    zip.file("/abs-escape.txt", "x");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await runImport({ file: asFile(bytes, "unsafe.zip"), onStage: () => {} });
    registry.revokeAll();
    const report = buildHealthReport(result);
    expect(report.status).toBe("problems");
    expect(report.files.some((f) => f.extraction === "blocked")).toBe(true);
    expect(report.safety.flags).toContain("path-traversal");
  });

  it("builds a failure report with the reason and no files", () => {
    const report = buildFailureReport({ name: "broken.zip", size: 12 }, { unavailableReason: "no crypto" }, { code: "corrupt-archive", title: "Corrupt", message: "bad directory" });
    expect(report.status).toBe("failed");
    expect(report.failure!.code).toBe("corrupt-archive");
    expect(report.archive.sha256Unavailable).toBe("no crypto");
    expect(report.safety.corruptionIndicators).toHaveLength(1);
    expect(healthReportToText(report)).toContain("unavailable (no crypto)");
  });

  it("produces safe download file names", () => {
    expect(healthReportFileName("../../etc/Chat: Bob?.zip", "json")).toBe("etc_Chat_Bob_-health-report.json");
    expect(healthReportFileName("", "txt")).toBe("archive-health-report.txt");
    expect(healthReportFileName("WhatsApp Chat — Zoë.zip", "txt").endsWith("-health-report.txt")).toBe(true);
    expect(healthReportFileName("a/b\\c.zip", "txt").includes("/")).toBe(false);
  });
});
