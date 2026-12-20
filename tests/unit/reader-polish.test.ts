import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { FileZip } from "../../src/core/largeZip";
import { readSource, validateSource } from "../../src/core/source";
import { participantMatches } from "../../src/core/participants";
import { DEFAULT_LIMITS } from "../../src/core/types";
import { inspectArchive, isUnsafePath, readEntry, sniffHeader } from "../../src/core/archive";

const text = "16/04/2026, 08:01 - Sam: Morning!\n16/04/2026, 08:03 - Lee: Hello!";
const cap = 2 * 1024 ** 3;
const noop = () => {};

describe("file-backed archives", () => {
  it("indexes the end of a virtual 2 GiB file without making a full buffer and refuses one byte more", async () => {
    // Move the central directory of a small archive to a large offset. Only
    // the local record and the tail actually exist. Fail on an unsliced read.
    const small = await new JSZip()
      .file("_chat.txt", text)
      .generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const start = small.readUInt32LE(small.length - 6);
    const gap = cap - small.length;
    small.writeUInt32LE(start + gap, small.length - 6);
    const file = {
      name: "two.zip",
      size: cap,
      arrayBuffer() {
        throw Error("whole file read");
      },
      slice(from: number, to: number) {
        expect(to - from).toBeLessThanOrEqual(65557);
        const bytes = Buffer.alloc(to - from);
        if (from < start) small.copy(bytes, 0, from, Math.min(to, start));
        if (to > gap + start) small.copy(bytes, Math.max(0, gap + start - from), Math.max(start, from - gap), to - gap);
        return new Blob([bytes]);
      },
    } as unknown as File;
    const source = await readSource(file, [], DEFAULT_LIMITS, noop, noop);
    expect(source.bytes).toBeUndefined();
    expect(source.integrity.sha256).toBeUndefined();
    const { inventory, zips } = await inspectArchive(file);
    expect(inventory.textEntries).toHaveLength(1);
    const member = zips.get("")!.file("_chat.txt")!;
    expect(new TextDecoder().decode(await readEntry(member, 1024))).toEqual(text);
    expect(() => validateSource({ ...file, size: cap + 1 }, [], DEFAULT_LIMITS)).toThrow(/exceeds/);
  });
  it.each(["STORE", "DEFLATE"] as const)(
    "reads prefixes and full %s members, checking cancellation, CRC and bounds",
    async (compression) => {
      const content = text.repeat(2048);
      const data = await new JSZip()
        .file("Chat.txt", content)
        .generateAsync({ type: "nodebuffer", compression, streamFiles: true, comment: "archive comment" });
      const open = () => FileZip.open(new Blob([Uint8Array.from(data)]));
      const zip = await open();
      expect(new TextDecoder().decode((await sniffHeader(zip, "Chat.txt", 8))!)).toEqual(content.slice(0, 8));
      const member = zip.file("Chat.txt")!;
      await expect(readEntry(member, content.length, { shouldCancel: () => true })).rejects.toMatchObject({
        code: "cancelled",
      });
      await expect(readEntry(member, 10)).rejects.toThrow(/size/);
      expect(new TextDecoder().decode(await readEntry(member, content.length))).toEqual(content);
      const dir = data.indexOf(Buffer.from([80, 75, 1, 2]));
      data[dir + 16] ^= 1;
      await expect(readEntry((await open()).file("Chat.txt")!, content.length)).rejects.toThrow(/CRC/);
      data.writeUInt32LE(0xffffffff, dir + 42);
      await expect(open()).rejects.toThrow(/bounds/);
    },
  );
  it("blocks traversal in a file-backed ZIP and never accepts encrypted members", async () => {
    const data = await new JSZip()
      .file("../other.txt", text, { createFolders: false })
      .generateAsync({ type: "nodebuffer" });
    const dir = data.indexOf(Buffer.from([80, 75, 1, 2]));
    const zip = await FileZip.open(new Blob([Uint8Array.from(data)]));
    expect(zip.file("other.txt")).toBeNull();
    expect(isUnsafePath(zip.file("../other.txt")!.name)).toBe(true);
    data[dir + 8] |= 1;
    await expect(FileZip.open(new Blob([Uint8Array.from(data)]))).rejects.toThrow(/Encrypted/);
  });
});

describe("participant lookup", () => {
  it("matches labels, local and international numbers, directional controls and digit sets", () => {
    const name = "\u200e+92 (300) 000-0000";
    for (const query of ["92300", "0300", "0092300", "03000000000", "۳۰۰۰۰۰۰", "٣٠٠٠٠٠٠", "(300) 000", "TEAM"])
      expect(participantMatches(query)(name, "Team")).toBe(true);
    expect(participantMatches("0")("Alex")).toBe(false);
    expect(participantMatches("555")("Alex")).toBe(false);
    expect(participantMatches("003")("Dave 3")).toBe(false);
  });
});
