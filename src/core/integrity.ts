/**
 * Local file-integrity helpers. Everything here uses the browser's Web Crypto
 * (also present in Node 20+). Nothing leaves the device.
 *
 * A SHA-256 value identifies a byte sequence. It does not prove who created a
 * file, that its content is authentic, or that it is legally admissible.
 */

export interface HashOutcome {
  sha256?: string;
  unavailableReason?: string;
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += HEX[bytes[i]];
  return out;
}

/** Above this size the whole-file read would risk exhausting memory; the reason is reported instead. */
export const MAX_HASH_BYTES = 64 * 1024 * 1024;

export async function sha256OfBytes(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto (crypto.subtle) is not available in this context. It requires a secure context such as HTTPS or localhost.");
  const digest = await subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return toHex(new Uint8Array(digest));
}

/** Never throws: failure is returned as a human-readable reason. */
export async function sha256OfBlob(blob: Blob, signal?: AbortSignal): Promise<HashOutcome> {
  if (signal?.aborted) return { unavailableReason: "Hashing was cancelled." };
  if (!globalThis.crypto?.subtle) return { unavailableReason: "Web Crypto is not available in this browser context." };
  if (blob.size > MAX_HASH_BYTES) {
    return { unavailableReason: `File is larger than the ${MAX_HASH_BYTES / 1024 ** 2} MB in-memory hashing limit. Import can continue, but duplicate detection is unavailable for this file.` };
  }
  try {
    if (signal?.aborted) return { unavailableReason: "Hashing was cancelled." };
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (signal?.aborted) return { unavailableReason: "Hashing was cancelled." };
    const sha256 = await sha256OfBytes(bytes);
    return signal?.aborted ? { unavailableReason: "Hashing was cancelled." } : { sha256 };
  } catch (err) {
    return { unavailableReason: err instanceof Error ? err.message : String(err) };
  }
}
