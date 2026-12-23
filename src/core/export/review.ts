import { sha256 } from "@noble/hashes/sha2";
import JSZip from "jszip";
import type { ArchiveEntry, ChatMessage } from "../types";
import { toHex } from "../integrity";
import { scanForLeaks, type ProtectedStrings, type OutputText } from "../redaction";
import { mediaAllowed, type ExportFormat, type ExportOptions } from "./options";
import type { PreparedExport } from "./prepare";
import { toTxt, toJson, describeSelection } from "./serialize";

export const hashNote = "SHA-256 identifies exact file bytes. It cannot establish who wrote the conversation.";
export const htmlLimit = 12 * 1024 * 1024;
export type Stop = () => boolean;
export function check(stop?: Stop) {
  if (stop?.()) throw new Error("Export cancelled");
}
export async function pause(stop?: Stop, ms = 0) {
  check(stop);
  await new Promise((resolve) => setTimeout(resolve, ms));
  check(stop);
}
// Stream even on HTTP previews where Web Crypto may be unavailable. Bound each read.
export async function digest(blob: Blob, stop?: Stop) {
  const hash = sha256.create();
  for (let i = 0; i < blob.size; i += 1048576) {
    check(stop);
    hash.update(new Uint8Array(await blob.slice(i, i + 1048576).arrayBuffer()));
  }
  check(stop);
  return toHex(hash.digest());
}
export interface MediaReview {
  record: number;
  file: string;
  reason: string;
  bytes: number;
}
export function reviewMedia(
  messages: ChatMessage[],
  options: ExportOptions,
  entries: Map<string, ArchiveEntry>,
  format: ExportFormat | "batch",
) {
  const omitted: MediaReview[] = [];
  const included = new Set<string>();
  let references = 0,
    bytes = 0,
    copies = 0;
  const vector = ["svg", "pdf", "png"].includes(format);
  const archive = format === "zip" || format === "documentation";
  for (const message of messages)
    for (const a of message.attachments) {
      references++;
      const entry = a.entryId ? entries.get(a.entryId) : undefined;
      const size = entry?.uncompressedSize ?? a.size ?? 0;
      const reason = a.redacted
        ? "Removed by redaction"
        : !entry
          ? a.status === "matched"
            ? "Unavailable"
            : a.status
          : format === "batch" || format === "print" || format === "csv" || format === "json" || format === "txt"
            ? "References only"
            : !options.includeMedia
              ? "Media switched off"
              : !mediaAllowed(a, options)
                ? "Category excluded"
                : vector &&
                    (a.status === "unsupported" ||
                      !entry.mime?.startsWith("image/") ||
                      entry.flags.includes("active-content"))
                  ? options.snapshotMedia &&
                    a.status === "matched" &&
                    !entry.flags.includes("active-content") &&
                    /^(audio|video)\//.test(entry.mime ?? "")
                    ? "Original omitted. Static preview if available."
                    : "Image preview unavailable"
                  : !archive && size > htmlLimit
                    ? "Over the 12 MiB embedding limit"
                    : "";
      if (reason || !entry)
        omitted.push({
          record: message.sequence + 1,
          file: a.linkedFilename || a.filename || a.category,
          reason,
          bytes: size,
        });
      else {
        if (!archive || !included.has(entry.id)) {
          bytes += size;
          copies++;
        }
        included.add(entry.id);
      }
    }
  return { references, omitted, files: included.size, copies, bytes };
}
export function guard(files: OutputText[], secrets?: ProtectedStrings) {
  if (secrets && scanForLeaks(files, secrets).length)
    throw new Error(
      "Privacy check blocked the download. A protected value remains in the generated text or a file name. Review the title, header and redaction rules.",
    );
}
export async function checkArchive(blob: Blob, secrets: ProtectedStrings, stop: Stop) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true });
  for (const f of Object.values(zip.files)) {
    check(stop);
    if (f.dir) continue;
    const text = /\.(?:txt|csv|md|json|html?|svg|xml|vtt|vcf|log)$/i.test(f.name) ? await f.async("string") : "";
    guard([{ name: f.name, text }], secrets);
  }
}
export function selectionHistory(part: PreparedExport) {
  return [
    describeSelection(part.doc, part.options),
    part.messages.length + " records selected in source order",
    part.redaction ? "Redaction applied to a copy" : "No redaction",
    "Generated locally",
  ];
}
export async function buildMany(parts: PreparedExport[], entries: Map<string, ArchiveEntry>, stop: Stop) {
  const zip = new JSZip();
  const files = [];
  const chats = [];
  const at = new Date().toISOString();
  for (const [i, part] of parts.entries()) {
    await pause(stop);
    const dir = "chat-" + String(i + 1).padStart(3, "0");
    const { doc, messages, options, protectedStrings } = part;
    if (!messages.length) throw new Error("Remove empty chats or widen the selection.");
    const media = reviewMedia(messages, options, entries, "batch");
    const info = {
      directory: dir,
      title: doc.title,
      records: messages.length,
      media,
      history: selectionHistory(part),
      redacted: !!part.redaction,
    };
    guard([{ name: "manifest.json", text: JSON.stringify(info) }], protectedStrings);
    chats.push(info);
    for (const ext of ["txt", "json"]) {
      const path = dir + "/conversation." + ext;
      const content = ext === "txt" ? toTxt(doc, messages, options) : toJson(doc, messages, options);
      guard([{ name: path, text: content }], protectedStrings);
      const blob = new Blob([content]);
      files.push({ path, sizeBytes: blob.size, sha256: await digest(blob, stop) });
      zip.file(path, content);
    }
  }
  const manifest = JSON.stringify(
    {
      generatedAt: at,
      chats,
      files,
      omittedReferences: chats.reduce((sum, c) => sum + c.media.omitted.length, 0),
      note: hashNote,
    },
    null,
    2,
  );
  zip.file("manifest.json", manifest);
  check(stop);
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  check(stop);
  for (const part of parts) if (part.protectedStrings) await checkArchive(blob, part.protectedStrings, stop);
  return { blob, manifest, files };
}
