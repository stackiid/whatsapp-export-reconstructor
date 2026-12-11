import { describe, expect, it } from "vitest";
import { scoreWhatsAppTextEntry, selectWhatsAppTextEntries, recognizeWhatsAppHeaders } from "@/core/whatsapp";
import type { ArchiveEntry } from "@/core/types";

const entry = (path: string, over: Partial<ArchiveEntry> = {}): ArchiveEntry => {
  const name = path.split("/").pop()!;
  return { id: path, path, name, extension: name.split(".").pop() ?? "", depth: 0, containerPath: "", kind: "text", signatureVerified: true, compressedSize: 100, uncompressedSize: 5000, flags: [], ...over };
};

describe("WhatsApp-only export recognition", () => {
  it("recognizes documented Android and iOS WhatsApp export filenames", () => {
    expect(scoreWhatsAppTextEntry(entry("Trip _chat.txt")).score).toBeGreaterThan(0);
    expect(scoreWhatsAppTextEntry(entry("WhatsApp Chat with Dana.txt")).score).toBeGreaterThan(0);
    expect(scoreWhatsAppTextEntry(entry("Message.txt")).score).toBeGreaterThan(0);
  });

  it("rejects unsafe and non-text archive entries", () => {
    expect(selectWhatsAppTextEntries([entry("../_chat.txt", { flags: ["path-traversal"] })])).toEqual([]);
    expect(selectWhatsAppTextEntries([entry("photo.jpg", { extension: "jpg", kind: "media" })])).toEqual([]);
  });

  it("orders candidates deterministically, independent of ZIP entry order", () => {
    const entries = [entry("b/WhatsApp Chat with B.txt"), entry("a/Trip _chat.txt"), entry("notes.txt")];
    const expected = selectWhatsAppTextEntries(entries).map((candidate) => candidate.entry.path);
    expect(selectWhatsAppTextEntries([...entries].reverse()).map((candidate) => candidate.entry.path)).toEqual(expected);
  });

  it("scores the same entry consistently", () => {
    const source = entry("Trip _chat.txt");
    expect(scoreWhatsAppTextEntry(source)).toEqual(scoreWhatsAppTextEntry({ ...source }));
  });

  it("recognizes timestamp-shaped WhatsApp message headers", () => {
    const result = recognizeWhatsAppHeaders("12/05/2024, 9:30 AM - Alex: Hello\nnot a message");
    expect(result.samples).toBeGreaterThan(0);
    expect(result.hits).toBeGreaterThan(0);
  });
});
