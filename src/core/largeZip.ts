/** Single-disk ZIP32 index for browser files too large to buffer in JSZip.
 * Keep the File, offsets and metadata. Never keep an entire media entry for
 * a header check. Central directory fields are untrusted, even for local files.
 */
const MAX_DIRECTORY = 32 * 1024 ** 2;
const FOOTER = 22;
const MAX_COMMENT = 0xffff;
const utf8 = new TextDecoder();
const u16 = (view: DataView, i: number) => view.getUint16(i, true);
const u32 = (view: DataView, i: number) => view.getUint32(i, true);

async function read(file: Blob, start: number, length: number) {
  if (start < 0 || start + length > file.size) throw Error("ZIP offset outside file.");
  const data = await file.slice(start, start + length).arrayBuffer();
  if (data.byteLength !== length) throw Error("Incomplete ZIP read.");
  return new DataView(data);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

export class FileMember {
  readonly dir = false;
  readonly unsafeOriginalName = undefined;
  constructor(
    private readonly source: Blob,
    private readonly offset: number,
    private readonly end: number,
    private readonly method: number,
    readonly name: string,
    readonly sizes: { compressed: number; uncompressed: number; crc32: number },
  ) {}

  async extract(limit: number, prefix: number | undefined, check: () => void) {
    check();
    const { compressed, uncompressed, crc32 } = this.sizes;
    if (uncompressed > limit) throw Error("ZIP member exceeds the reserved size.");
    const header = await read(this.source, this.offset, 30);
    if (u32(header, 0) !== 0x04034b50 || u16(header, 6) & 1 || u16(header, 8) !== this.method)
      throw Error("Invalid or encrypted local file header.");
    const length = u16(header, 26);
    const start = this.offset + 30 + length + u16(header, 28);
    if (start + compressed > this.end || (this.method === 0 && compressed !== uncompressed))
      throw Error("Invalid ZIP data bounds.");
    if (utf8.decode(await read(this.source, this.offset + 30, length)) !== this.name)
      throw Error("ZIP filename mismatch.");
    check();
    const want = Math.min(prefix ?? uncompressed, uncompressed);
    const partial = want < uncompressed;
    if (partial && this.method === 0) return new Uint8Array((await read(this.source, start, want)).buffer);
    const blob = this.source.slice(start, start + compressed);
    const stream =
      this.method === 8 ? blob.stream().pipeThrough(new DecompressionStream("deflate-raw")) : blob.stream();
    const reader = stream.getReader();
    const output = new Uint8Array(want);
    let written = 0,
      crc = 0xffffffff;
    try {
      for (;;) {
        check();
        const { done, value } = await reader.read();
        check();
        if (done) break;
        if (written + value.length > uncompressed) throw Error("ZIP data exceeds declared length.");
        const bytes = value.subarray(0, want - written);
        output.set(bytes, written);
        written += bytes.length;
        if (partial && written === want) return output;
        if (!partial) for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      }
      if (written !== uncompressed || ~crc >>> 0 !== crc32) throw Error("ZIP length or CRC mismatch.");
      return output;
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
}

export class FileZip {
  private readonly members = new Map<string, FileMember>();
  file(path: string) {
    return this.members.get(path) ?? null;
  }
  forEach(visit: (name: string, item: FileMember) => void) {
    this.members.forEach((item, name) => visit(name, item));
  }

  static async open(source: Blob) {
    const start = Math.max(0, source.size - FOOTER - MAX_COMMENT);
    const tail = await read(source, start, source.size - start);
    let p = tail.byteLength - FOOTER;
    for (; p >= 0; p--) {
      if (u32(tail, p) === 0x06054b50 && p + FOOTER + u16(tail, p + 20) === tail.byteLength) break;
    }
    if (p < 0) throw Error("Missing ZIP directory.");
    const count = u16(tail, p + 10),
      length = u32(tail, p + 12),
      offset = u32(tail, p + 16);
    if (u32(tail, p + 4) || u16(tail, p + 8) !== count || offset === 0xffffffff || length === 0xffffffff)
      throw Error("Choose a single, standard ZIP file without ZIP64 extensions.");
    if (length > MAX_DIRECTORY || offset + length !== start + p || count * 46 > length)
      throw Error("Invalid or oversized ZIP directory.");
    const directory = await read(source, offset, length);
    const zip = new FileZip();
    let at = 0;
    for (let index = 0; index < count; index++) {
      if (at + 46 > length || u32(directory, at) !== 0x02014b50) throw Error("Invalid ZIP entry.");
      const flags = u16(directory, at + 8),
        method = u16(directory, at + 10);
      const crc32 = u32(directory, at + 16),
        compressed = u32(directory, at + 20),
        uncompressed = u32(directory, at + 24);
      const nameSize = u16(directory, at + 28),
        location = u32(directory, at + 42);
      const next = at + 46 + nameSize + u16(directory, at + 30) + u16(directory, at + 32);
      if (flags & 1) throw Error("Encrypted ZIP entry.");
      if (method !== 0 && method !== 8) throw Error("Use stored or DEFLATE compression.");
      if (
        !nameSize ||
        nameSize > 4096 ||
        next > length ||
        u16(directory, at + 34) ||
        location + 30 + compressed > offset
      )
        throw Error("Invalid ZIP member bounds.");
      const name = utf8.decode(new Uint8Array(directory.buffer, at + 46, nameSize));
      if (!name.endsWith("/") && !(u32(directory, at + 38) & 16)) {
        if (zip.members.has(name) || name.includes("\0")) throw Error("Ambiguous ZIP path.");
        zip.members.set(
          name,
          new FileMember(source, location, offset, method, name, { compressed, uncompressed, crc32 }),
        );
      }
      at = next;
    }
    if (at !== length) throw Error("Inconsistent ZIP directory length.");
    return zip;
  }
}
