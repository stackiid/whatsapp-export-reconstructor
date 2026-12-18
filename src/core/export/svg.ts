import { linkLabel } from "../associate";
/**
 * Dedicated export renderer.
 *
 * Export never screenshots the visible viewport: it lays the normalized
 * conversation out from scratch, paginates it, and emits SVG. Text stays as
 * real vector text; only photographs remain raster because they are raster
 * sources. Long conversations are chunked across pages, including mid-message
 * splits for bodies taller than one page.
 */

import { registry } from "../resources";
import type { ArchiveEntry, ChatDocument, ChatMessage } from "../types";
import { formatDayLabel } from "../search";
import { exportHeader, exportTitle, mediaAllowed, type ExportOptions } from "./options";

const MARGIN = 44;
const FOOTER_H = 34;
const RUNNING_HEADER_H = 30;
const MAX_BUBBLE_WIDTH_RATIO = 0.78;
/**
 * XML 1.0 forbids most C0 control characters, U+FFFE/U+FFFF and unpaired surrogates.
 * One such character in a message would make the whole SVG fail to open, so they are
 * removed (or replaced by U+FFFD for unpaired surrogates) at the serialization boundary.
 */
export function stripXmlInvalid(value: string): string {
  return value
    .replace(/[^\t\n\r\u0020-\ufffd]/g, "")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");
}

const BODY_FONT = "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
const DISPLAY_FONT = "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

const ACCENTS = ["#0f766e", "#b45309", "#1d4ed8", "#be123c", "#15803d", "#0e7490", "#9a3412", "#4d7c0f"];

interface Palette {
  page: string;
  bubbleIn: string;
  bubbleOut: string;
  text: string;
  meta: string;
  chip: string;
  rule: string;
  mediaBox: string;
}

function paletteFor(options: ExportOptions): Palette {
  const dark = options.theme === "dark";
  if (options.appearance === "faithful") {
    return dark
      ? {
          page: "#0b141a",
          bubbleIn: "#202c33",
          bubbleOut: "#005c4b",
          text: "#e9edef",
          meta: "#8696a0",
          chip: "#182229",
          rule: "#233138",
          mediaBox: "#0f1a20",
        }
      : {
          page: "#efeae2",
          bubbleIn: "#ffffff",
          bubbleOut: "#d9fdd3",
          text: "#111b21",
          meta: "#667781",
          chip: "#ffffff",
          rule: "#e0dad2",
          mediaBox: "#f7f4ef",
        };
  }
  return dark
    ? {
        page: "#0e1512",
        bubbleIn: "#1b2320",
        bubbleOut: "#123b31",
        text: "#e8efec",
        meta: "#8aa39b",
        chip: "#16211d",
        rule: "#223029",
        mediaBox: "#131c19",
      }
    : {
        page: "#f6f8f7",
        bubbleIn: "#ffffff",
        bubbleOut: "#e6f4ef",
        text: "#0b141a",
        meta: "#5b6b67",
        chip: "#ffffff",
        rule: "#e2e8e5",
        mediaBox: "#f2f6f4",
      };
}

export const escapeXml = (v: string): string =>
  stripXmlInvalid(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

let measureCtx: CanvasRenderingContext2D | null = null;
function ctx(): CanvasRenderingContext2D {
  if (!measureCtx) {
    const canvas = document.createElement("canvas");
    measureCtx = canvas.getContext("2d");
  }
  if (!measureCtx) throw new Error("Canvas 2D context unavailable; SVG export cannot measure text in this browser");
  return measureCtx;
}

function wrapText(text: string, font: string, maxWidth: number): string[] {
  const c = ctx();
  c.font = font;
  const out: string[] = [];
  const safeWidth = maxWidth * 0.96;
  for (const paragraph of text.split("\n")) {
    if (paragraph.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(/(\s+)/)) {
      const candidate = line + word;
      if (c.measureText(candidate).width > safeWidth && line.trim().length > 0) {
        out.push(line.replace(/\s+$/, ""));
        line = word.replace(/^\s+/, "");
      } else {
        line = candidate;
      }
      if (c.measureText(line).width > safeWidth) {
        // Very long unbroken token: hard break it so it cannot overflow the page.
        let piece = "";
        const graphemes =
          typeof Intl.Segmenter === "function"
            ? new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(line)
            : line;
        for (const token of graphemes) {
          const ch = typeof token === "string" ? token : token.segment;
          if (piece && c.measureText(piece + ch).width > safeWidth) {
            out.push(piece);
            piece = "";
          }
          piece += ch;
        }
        line = piece;
      }
    }
    out.push(line);
  }
  return out;
}

class PageBuilder {
  ops: string[] = [];
  constructor(
    public index: number,
    public w: number,
    public h: number,
    public palette: Palette,
  ) {
    this.ops.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${palette.page}"/>`);
  }
  rect(x: number, y: number, w: number, h: number, fill: string, r = 0, stroke?: string, dash?: string) {
    const s = stroke ? ` stroke="${stroke}" stroke-width="1"${dash ? ` stroke-dasharray="${dash}"` : ""}` : "";
    this.ops.push(
      `<rect x="${round(x)}" y="${round(y)}" width="${round(Math.max(0, w))}" height="${round(Math.max(0, h))}" rx="${r}" fill="${fill}"${s}/>`,
    );
  }
  text(
    x: number,
    y: number,
    value: string,
    size: number,
    weight: number,
    fill: string,
    anchor: "start" | "middle" | "end" = "start",
    family = BODY_FONT,
  ) {
    this.ops.push(
      `<text x="${round(x)}" y="${round(y)}" font-family='${family}' font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" xml:space="preserve">${escapeXml(value)}</text>`,
    );
  }
  image(x: number, y: number, w: number, h: number, href: string, radius = 6) {
    const id = `clip-${this.index}-${this.ops.length}`;
    this.ops.push(
      `<defs><clipPath id="${id}"><rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${radius}"/></clipPath></defs>`,
    );
    this.ops.push(
      `<image x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" href="${href}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }
  path(d: string, fill: string, transform?: string) {
    this.ops.push(`<path d="${d}" fill="${fill}"${transform ? ` transform="${transform}"` : ""}/>`);
  }
  line(x1: number, y1: number, x2: number, y2: number, stroke: string, width = 1) {
    this.ops.push(
      `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" stroke="${stroke}" stroke-width="${width}"/>`,
    );
  }
  toSvg(total: number, showNumbers = true): string {
    const footer = [
      `<line x1="${MARGIN}" y1="${this.h - FOOTER_H + 8}" x2="${this.w - MARGIN}" y2="${this.h - FOOTER_H + 8}" stroke="${this.palette.rule}" stroke-width="1"/>`,
      `<text x="${MARGIN}" y="${this.h - FOOTER_H + 24}" font-family='${BODY_FONT}' font-size="10.5" fill="${this.palette.meta}">Reconstructed locally${showNumbers ? ` · page ${this.index + 1} of ${total}` : ""}</text>`,
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}">${this.ops.join("")}${footer.join("")}</svg>`;
  }
}

const round = (n: number): number => Math.round(n * 100) / 100;

export interface SvgRenderInput {
  doc: ChatDocument;
  messages: ChatMessage[];
  options: ExportOptions;
  entriesById: Map<string, ArchiveEntry>;
  onProgress?: (page: number, message: number, totalMessages: number) => void;
  shouldCancel?: () => boolean;
}

export interface SvgRenderResult {
  pages: { svg: string; width: number; height: number; index: number }[];
  embeddedMedia: number;
  skippedMedia: string[];
  layoutMs: number;
}

export async function renderSvgPages(input: SvgRenderInput): Promise<SvgRenderResult> {
  const started = Date.now();
  const { doc, messages, options, entriesById } = input;
  const palette = paletteFor(options);
  const w = options.pageWidth;
  const h = options.pageHeight;
  const contentWidth = w - MARGIN * 2;
  const maxBubbleWidth = contentWidth * MAX_BUBBLE_WIDTH_RATIO;

  const accentFor = new Map<string, string>();
  doc.participants.forEach((p, i) => accentFor.set(p.id, ACCENTS[i % ACCENTS.length]));

  const title = exportTitle(doc, options);
  const builders: PageBuilder[] = [];
  let page = new PageBuilder(0, w, h, palette);
  builders.push(page);
  let y = MARGIN;

  const newPage = () => {
    page = new PageBuilder(builders.length, w, h, palette);
    builders.push(page);
    page.rect(0, 0, w, RUNNING_HEADER_H + 12, palette.page);
    page.text(
      MARGIN,
      26,
      wrapText(title, `600 11.5px ${DISPLAY_FONT}`, contentWidth - 75)[0],
      11.5,
      600,
      palette.meta,
      "start",
      DISPLAY_FONT,
    );
    if (options.pageNumbers) page.text(w - MARGIN, 26, `page ${builders.length}`, 10.5, 400, palette.meta, "end");
    page.line(MARGIN, RUNNING_HEADER_H + 8, w - MARGIN, RUNNING_HEADER_H + 8, palette.rule);
    y = MARGIN + RUNNING_HEADER_H + 14;
  };

  // ---- Page 1 document header ------------------------------------------
  for (const line of wrapText(title, `800 24px ${DISPLAY_FONT}`, contentWidth)) {
    page.text(MARGIN, y + 22, line, 24, 800, palette.text, "start", DISPLAY_FONT);
    y += 30;
  }
  y += 8;
  for (const line of wrapText(
    "Independent open-source tool. Not affiliated with, sponsored by, or endorsed by WhatsApp or Meta.",
    `400 10px ${BODY_FONT}`,
    contentWidth,
  )) {
    page.text(MARGIN, y + 11, line, 10, 400, palette.meta);
    y += 14;
  }
  y += 6;
  page.text(
    MARGIN,
    y + 12,
    `${doc.kind === "group" ? "Group conversation" : doc.kind === "direct" ? "One-to-one conversation" : "Conversation type not determinable"} · ${messages.length.toLocaleString()} records`,
    12,
    500,
    palette.meta,
  );
  y += 24;
  page.text(
    MARGIN,
    y + 12,
    `Platform: ${doc.sourcePlatform} · date convention: ${doc.dateConvention} · encoding: ${doc.importSummary.encoding}`,
    11,
    400,
    palette.meta,
  );
  y += 20;
  const participantLine = doc.participants.map((p) => p.displayName).join(", ") || "No senders identified";
  const participantLines = wrapText(`Participants: ${participantLine}`, `400 11px ${BODY_FONT}`, contentWidth);
  for (const line of participantLines.slice(0, 3)) {
    page.text(MARGIN, y + 12, line, 11, 400, palette.meta);
    y += 15;
  }
  const customHeader = exportHeader(options);
  if (customHeader) {
    for (const paragraph of customHeader.split("\n").filter(Boolean)) {
      for (const line of wrapText(paragraph, `500 12px ${BODY_FONT}`, contentWidth)) {
        if (y + 36 > h - MARGIN - FOOTER_H) newPage();
        page.text(MARGIN, y + 12, line, 12, 500, palette.text);
        y += 16;
      }
    }
  }
  y += 6;
  page.line(MARGIN, y, w - MARGIN, y, palette.rule);
  y += 18;

  let embeddedMedia = 0;
  const skippedMedia: string[] = [];
  let lastDay = "";

  for (let i = 0; i < messages.length; i += 1) {
    if (input.shouldCancel?.()) throw new Error("Export cancelled");
    const m = messages[i];
    const day = m.timestampIso ? m.timestampIso.slice(0, 10) : "";

    if (day && day !== lastDay) {
      lastDay = day;
      const label = formatDayLabel(day);
      const chipW = Math.min(contentWidth, ctx().measureText(label).width + 34);
      if (y + 34 > h - MARGIN - FOOTER_H) newPage();
      y += 8;
      page.rect((w - chipW) / 2, y, chipW, 22, palette.chip, 11, palette.rule);
      page.text(w / 2, y + 15, label, 11, 600, palette.meta, "middle");
      y += 32;
    }

    // ---- system event chips -------------------------------------------
    if (m.isSystemEvent && !m.senderName && m.attachments.length === 0) {
      const lines = wrapText(
        (m.body || "System event") + " · " + m.rawTimestamp,
        `400 11.5px ${BODY_FONT}`,
        contentWidth * 0.86,
      );
      const perPage = Math.max(1, Math.floor((h - 2 * MARGIN - FOOTER_H - RUNNING_HEADER_H - 30) / 15));
      for (let at = 0; at < lines.length; at += perPage) {
        const chunk = lines.slice(at, at + perPage);
        const boxH = chunk.length * 15 + 14;
        if (y + boxH > h - MARGIN - FOOTER_H) newPage();
        const boxW = Math.min(contentWidth, Math.max(...chunk.map((l) => ctx().measureText(l).width)) + 28);
        page.rect((w - boxW) / 2, y, boxW, boxH, palette.chip, 8, palette.rule);
        chunk.forEach((line, li) => page.text(w / 2, y + 18 + li * 15, line, 11.5, 400, palette.meta, "middle"));
        y += boxH + 8;
      }
      input.onProgress?.(builders.length, i + 1, messages.length);
      if (i % 25 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }

    // ---- media blocks (measured before the bubble height is known) -----
    const mediaBlocks: { height: number; draw: (x: number, y: number, width: number) => Promise<void> }[] = [];
    for (const a of m.attachments) {
      const entry = a.entryId ? entriesById.get(a.entryId) : undefined;
      const boxWidth = Math.min(260, maxBubbleWidth - 20);
      if (mediaAllowed(a, options) && entry && a.status !== "missing") {
        const mime = entry.mime ?? "";
        if (a.status !== "unsupported" && mime.startsWith("image/") && !entry.flags.includes("active-content")) {
          const dataUrl = await registry.getDataUrl(entry);
          if (dataUrl) {
            const dims = await imageSize(dataUrl);
            if (!dims)
              throw new Error("An image could not be decoded. Turn off media or choose ZIP to preserve original bytes.");
            embeddedMedia += 1;
            const ratio = dims ? dims.width / dims.height : 4 / 3;
            const boxH = Math.min(220, Math.max(90, boxWidth / Math.max(0.4, ratio)));
            mediaBlocks.push({
              height: boxH + 18,
              draw: async (x, by) => {
                page.image(x, by, boxWidth, boxH, dataUrl);
                page.text(
                  x,
                  by + boxH + 13,
                  `${linkLabel(a) || a.status} · ${a.linkedFilename || a.filename || "image"}`,
                  10,
                  400,
                  palette.meta,
                );
              },
            });
            continue;
          }
          skippedMedia.push(a.filename || "attachment");
        } else {
          skippedMedia.push(`${a.filename || "attachment"} (not embeddable in vector output)`);
        }
      }
      const label = a.linkedFilename || a.filename || `${a.category} attachment`;
      const sub =
        linkLabel(a) ||
        (a.status === "omitted" ? "Omitted by export" : "") ||
        (a.status === "missing" || a.status === "ambiguous"
          ? `${a.status} — ${a.statusReason}`
          : `${a.status} · ${a.mimeType ?? "type from extension"}`);
      mediaBlocks.push({
        height: 66,
        draw: async (x, by) => {
          page.rect(
            x,
            by,
            boxWidth,
            48,
            palette.mediaBox,
            6,
            palette.rule,
            a.status === "missing" || a.status === "ambiguous" ? "4 3" : undefined,
          );
          drawGlyph(page, a.category, x + 12, by + 14, palette.meta);
          const labelLines = wrapText(label, `600 11.5px ${BODY_FONT}`, boxWidth - 52).slice(0, 2);
          labelLines.forEach((l, li) => page.text(x + 40, by + 19 + li * 14, l, 11.5, 600, palette.text));
          const subLines = wrapText(sub, `400 10px ${BODY_FONT}`, boxWidth - 52);
          page.text(x + 40, by + 19 + labelLines.length * 14 + 2, subLines[0] ?? "", 10, 400, palette.meta);
        },
      });
    }

    // ---- bubble layout -------------------------------------------------
    const mine = options.meId !== undefined && m.senderId === options.meId;
    const showSender = Boolean(m.senderName);
    const bodyFont = `400 13.5px ${BODY_FONT}`;
    const bodyLines = m.body ? wrapText(m.body, bodyFont, maxBubbleWidth - 20) : [];
    const metaText = m.rawTimestamp || m.timestampIso || "no timestamp in source";
    const padTop = 8;
    const padBottom = 18;
    const senderLines = showSender ? wrapText(m.senderName ?? "", `600 11.5px ${BODY_FONT}`, maxBubbleWidth - 24) : [];
    const senderH = senderLines.length * 16;
    const mediaH = mediaBlocks.reduce((sum, b) => sum + b.height, 0);
    const lineH = 18;

    // Split bodies taller than one page instead of dropping content.
    const maxHeight = h - 2 * MARGIN - FOOTER_H - RUNNING_HEADER_H - 14;
    const chunks: string[][] = [];
    if (mediaH + senderH + padTop + padBottom > maxHeight)
      throw new Error(
        "A record has too many attachments or an unusually long sender name for this page. Try HTML or TXT.",
      );
    let at = 0;
    do {
      const room = maxHeight - padTop - padBottom - (chunks.length ? 0 : mediaH + senderH);
      const take = Math.max(0, Math.floor(room / lineH));
      chunks.push(bodyLines.slice(at, at + take));
      at += take;
    } while (at < bodyLines.length);

    for (let ci = 0; ci < chunks.length; ci += 1) {
      const lines = chunks[ci];
      const isFirst = ci === 0;
      const isLast = ci === chunks.length - 1;
      const bubbleH = padTop + (isFirst ? senderH : 0) + lines.length * lineH + (isFirst ? mediaH : 0) + padBottom;
      if (y + bubbleH > h - MARGIN - FOOTER_H) newPage();

      ctx().font = bodyFont;
      const bubbleW = Math.min(
        maxBubbleWidth,
        Math.max(
          140,
          ...lines.map((l) => ctx().measureText(l).width + 24),
          ...(m.senderName ? [ctx().measureText(m.senderName).width + 24] : [0]),
          mediaH > 0 ? 280 : 0,
        ),
      );
      const x = mine ? w - MARGIN - bubbleW : MARGIN;
      const fill = mine ? palette.bubbleOut : palette.bubbleIn;
      page.rect(x, y, bubbleW, bubbleH, fill, 8, options.appearance === "modern" ? palette.rule : undefined);
      if (options.appearance === "modern") {
        page.rect(
          mine ? x + bubbleW - 3 : x,
          y + 6,
          3,
          bubbleH - 12,
          mine ? "#00a884" : m.senderId ? (accentFor.get(m.senderId) ?? palette.rule) : palette.rule,
        );
      }

      let cy = y + padTop;
      if (isFirst && showSender && m.senderName) {
        const accent = m.senderId ? (accentFor.get(m.senderId) ?? palette.text) : palette.text;
        senderLines.forEach((line, index) =>
          page.text(x + 12, cy + 11 + 16 * index, line, 11.5, 600, mine ? palette.text : accent),
        );
        cy += senderH;
      }
      if (isFirst) {
        for (const block of mediaBlocks) {
          await block.draw(x + 10, cy + 2, bubbleW - 20);
          cy += block.height;
        }
      }
      lines.forEach((line, li) => {
        page.text(x + 12, cy + 13 + li * lineH, line, 13.5, 400, palette.text);
      });
      cy += lines.length * lineH;

      const stamp = isLast ? metaText : `${metaText} (continued)`;
      page.text(x + bubbleW - 10, cy + 12, stamp, 9.5, 400, palette.meta, "end");
      y += bubbleH + 6;
    }

    input.onProgress?.(builders.length, i + 1, messages.length);
    if (i % 25 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const total = builders.length;
  return {
    pages: builders.map((b) => ({ svg: b.toSvg(total, options.pageNumbers), width: w, height: h, index: b.index })),
    embeddedMedia,
    skippedMedia,
    layoutMs: Date.now() - started,
  };
}

function drawGlyph(page: PageBuilder, category: string, x: number, y: number, color: string) {
  if (category === "video") {
    page.path(`M${x} ${y} L${x + 18} ${y + 10} L${x} ${y + 20} Z`, color);
    return;
  }
  if (category === "audio") {
    for (let i = 0; i < 4; i += 1) {
      const bh = 6 + ((i * 7) % 14);
      page.rect(x + i * 5, y + 10 - bh / 2, 3, bh, color, 1);
    }
    return;
  }
  if (category === "image" || category === "sticker") {
    page.rect(x, y, 20, 18, "none", 2, color);
    page.path(
      `M${x + 3} ${y + 14} L${x + 8} ${y + 8} L${x + 12} ${y + 12} L${x + 15} ${y + 9} L${x + 17} ${y + 14} Z`,
      color,
    );
    return;
  }
  page.rect(x + 2, y, 15, 19, "none", 2, color);
  page.line(x + 5, y + 6, x + 14, y + 6, color);
  page.line(x + 5, y + 10, x + 14, y + 10, color);
  page.line(x + 5, y + 14, x + 11, y + 14, color);
}

function imageSize(dataUrl: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = dataUrl;
  });
}
