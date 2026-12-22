/**
 * File identification by magic bytes.
 *
 * Extension-based guessing is used only as a fallback and is always reported
 * as unverified, because imported archives are untrusted input and MIME
 * spoofing is part of the threat model.
 */

import type { AttachmentCategory } from "./types";

export interface SignatureResult {
  mime?: string;
  category?: AttachmentCategory;
  activeContent: boolean;
  isArchive: boolean;
  label: string;
}

const hex = (b: Uint8Array, start: number, len: number): string => {
  let out = "";
  for (let i = start; i < Math.min(start + len, b.length); i += 1) {
    out += b[i].toString(16).padStart(2, "0");
  }
  return out;
};

const ascii = (b: Uint8Array, start: number, len: number): string => {
  let out = "";
  for (let i = start; i < Math.min(start + len, b.length); i += 1) {
    const c = b[i];
    out += c >= 32 && c < 127 ? String.fromCharCode(c) : ".";
  }
  return out;
};

export const MIN_SNIFF_BYTES = 32;

export function detectSignature(bytes: Uint8Array): SignatureResult {
  if (bytes.length === 0) return { activeContent: false, isArchive: false, label: "empty file" };

  const head = hex(bytes, 0, 16);
  const riff = ascii(bytes, 0, 12);

  if (head.startsWith("ffd8ff")) {
    return { mime: "image/jpeg", category: "image", activeContent: false, isArchive: false, label: "JPEG image" };
  }
  if (head.startsWith("89504e470d0a1a0a")) {
    return { mime: "image/png", category: "image", activeContent: false, isArchive: false, label: "PNG image" };
  }
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") {
    return { mime: "image/gif", category: "image", activeContent: false, isArchive: false, label: "GIF image" };
  }
  if (riff.startsWith("RIFF") && riff.slice(8, 12) === "WEBP") {
    // Animated WEBP carries a VP8X chunk with the animation flag set.
    const isAnimated = ascii(bytes, 12, 4) === "VP8X" && Boolean(bytes[20] & 2);
    return {
      mime: "image/webp",
      category: "image",
      activeContent: false,
      isArchive: false,
      label: isAnimated ? "WEBP image (may be animated)" : "WEBP image",
    };
  }
  if (riff.startsWith("RIFF") && riff.slice(8, 12) === "WAVE") {
    return { mime: "audio/wav", category: "audio", activeContent: false, isArchive: false, label: "WAV audio" };
  }
  if (ascii(bytes, 0, 4) === "ftyp" || ascii(bytes, 4, 4) === "ftyp") {
    const major = ascii(bytes, 8, 4);
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(major)) {
      return { mime: "image/heic", category: "image", activeContent: false, isArchive: false, label: "HEIF image" };
    }
    if (/^(M4A |M4B |M4P )$/.test(major)) {
      return { mime: "audio/mp4", category: "audio", activeContent: false, isArchive: false, label: "MPEG-4 audio" };
    }
    const isQuickTime = major === "qt  ";
    return {
      mime: isQuickTime ? "video/quicktime" : "video/mp4",
      category: "video",
      activeContent: false,
      isArchive: false,
      label: `ISO base media container (brand: ${major || "unknown"})`,
    };
  }
  if (ascii(bytes, 0, 5) === "#!AMR") {
    return { mime: "audio/amr", category: "audio", activeContent: false, isArchive: false, label: "AMR audio" };
  }
  if (ascii(bytes, 0, 4) === "OggS") {
    return { mime: "audio/ogg", category: "audio", activeContent: false, isArchive: false, label: "Ogg container (Opus/Vorbis)" };
  }
  if (ascii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return { mime: "audio/mpeg", category: "audio", activeContent: false, isArchive: false, label: "MP3 audio" };
  }
  if (ascii(bytes, 4, 4) === "ftyp") {
    return { mime: "video/mp4", category: "video", activeContent: false, isArchive: false, label: "MP4 video" };
  }
  if (ascii(bytes, 0, 4) === "%PDF") {
    return { mime: "application/pdf", category: "document", activeContent: false, isArchive: false, label: "PDF document" };
  }
  if (head.startsWith("504b0304") || head.startsWith("504b0506") || head.startsWith("504b0708")) {
    return { mime: "application/zip", activeContent: false, isArchive: true, label: "ZIP archive" };
  }
  if (head.startsWith("1f8b")) {
    return { mime: "application/gzip", activeContent: false, isArchive: true, label: "Gzip stream" };
  }
  if (head.startsWith("d0cf11e0a1b11ae1")) {
    return { mime: "application/x-cfbf", category: "document", activeContent: false, isArchive: false, label: "Legacy Office/compound file" };
  }
  if (ascii(bytes, 0, 11).toUpperCase() === "BEGIN:VCARD") {
    return { mime: "text/vcard", category: "document", activeContent: false, isArchive: false, label: "vCard contact" };
  }
  if (head.startsWith("504b")) {
    return { mime: "application/zip", activeContent: false, isArchive: true, label: "ZIP archive (partial header)" };
  }
  // Text-ish / markup detection.
  const trimmed = ascii(bytes, 0, Math.min(bytes.length, 16)).replace(/^\.\s*/, "");
  if (trimmed.startsWith("<svg") || head.startsWith("3c3f786d6c")) {
    // SVG can carry script: always treated as active content, never rendered inline.
    return { mime: "image/svg+xml", category: "image", activeContent: true, isArchive: false, label: "SVG (active content, not rendered)" };
  }
  const markup = ascii(bytes, 0, Math.min(bytes.length, 64)).trimStart().toLowerCase();
  if (/^(<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>]|<script[\s>]|<iframe[\s>]|<meta[\s>]|<link[\s>]|<form[\s>])/.test(markup)) {
    // HTML can carry script. Never rendered inline and never presented as media.
    return { mime: "text/html", category: undefined, activeContent: true, isArchive: false, label: "HTML (active content, not rendered)" };
  }
  if (looksLikeText(bytes)) {
    return { mime: "text/plain", category: undefined, activeContent: false, isArchive: false, label: "Plain text" };
  }
  return { activeContent: false, isArchive: false, label: "Unidentified binary" };
}

export function looksLikeText(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  let control = 0;
  for (let i = 0; i < limit; i += 1) {
    const b = bytes[i];
    if (b === 9 || b === 10 || b === 13) continue;
    if (b < 32) control += 1;
  }
  return control === 0;
}

const EXT_CATEGORY: Record<string, AttachmentCategory> = {
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", heic: "image", bmp: "image",
  mp4: "video", mov: "video", m4v: "video", "3gp": "video", webm: "video", avi: "video", mkv: "video",
  opus: "audio", ogg: "audio", mp3: "audio", m4a: "audio", aac: "audio", wav: "audio", amr: "audio",
  pdf: "document", doc: "document", docx: "document", xls: "document", xlsx: "document", ppt: "document",
  pptx: "document", vcf: "document", csv: "document", rtf: "document", epub: "document",
  webp_sticker: "sticker",
};

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", "3gp": "video/3gpp",
  webm: "video/webm", opus: "audio/ogg", ogg: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4",
  amr: "audio/amr", bmp: "image/bmp", aac: "audio/aac", wav: "audio/wav", pdf: "application/pdf", vcf: "text/vcard", txt: "text/plain",
  zip: "application/zip",
};

/**
 * WhatsApp stickers are WebP files with sticker, STI or STK labels in the name.
 * Signature alone cannot distinguish a sticker from a plain WEBP image, so the
 * filename pattern is used as supporting evidence and reported as inference.
 */
export function isLikelySticker(name: string, mime?: string): boolean {
  const lower = name.toLowerCase();
  if (!lower.endsWith(".webp")) return false;
  if (mime && mime !== "image/webp") return false;
  return /(^|[^a-z])st[ik][-_]/.test(lower) || lower.includes("sticker");
}

export function categoryFromExtension(ext: string, name: string): AttachmentCategory | undefined {
  const e = ext.toLowerCase();
  if (e === "webp" && isLikelySticker(name, "image/webp")) return "sticker";
  return EXT_CATEGORY[e];
}

export function mimeFromExtension(ext: string): string | undefined {
  return EXT_MIME[ext.toLowerCase()];
}

export function isAnimatedCategory(category?: AttachmentCategory, mime?: string): boolean {
  return mime === "image/gif" || (mime === "image/webp" && category === "sticker");
}

/** Candidate preview types. Actual support is determined when the browser decodes the file. */
export const BROWSER_RENDERABLE: Record<string, "image" | "video" | "audio" | "none"> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/gif": "image",
  "image/webp": "image",
  "image/bmp": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/quicktime": "video",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "audio/mp4": "audio",
  "audio/aac": "audio",
  "audio/ogg": "audio",
  "audio/amr": "none",
  "application/pdf": "none",
  "image/heic": "none",
  "image/svg+xml": "none",
};
