import { snapshotMedia } from "./snapshotMedia";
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
    public chat = false,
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
    const footer = this.chat
      ? [
          `<rect x="0" y="${this.h - 26}" width="${this.w}" height="26" fill="${this.palette.chip}"/>`,
          `<text x="${this.w / 2}" y="${this.h - 9}" font-family='${BODY_FONT}' font-size="11" text-anchor="middle" fill="${this.palette.meta}">Reconstructed locally${showNumbers ? ` · page ${this.index + 1} of ${total}` : ""}</text>`,
        ]
      : [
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
  if (input.options.appearance === "faithful") return renderChatPages(input);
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
              throw new Error(
                "An image could not be decoded. Turn off media or choose ZIP to preserve original bytes.",
              );
            embeddedMedia += 1;
            const ratio = dims ? dims.width / dims.height : 4 / 3;
            const boxH = Math.min(220, boxWidth / ratio);
            mediaBlocks.push({
              height: boxH + 18,
              draw: async (x, by) => {
                page.image(x, by, Math.min(boxWidth, boxH * ratio), boxH, dataUrl);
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
          ? `${a.status} - ${a.statusReason}`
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
    const senderLines = showSender
      ? wrapText(m.senderName ?? "", `600 11.5px ${BODY_FONT}`, maxBubbleWidth - 24)
      : [];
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

// Static artwork matching the reader wallpaper. Only palette values are variable.
function drawWallpaper(page: PageBuilder, dark: boolean) {
  page.ops.push(
    `<defs><g id="wall"><g fill='none' stroke='${dark ? "#93aab5" : "#826c57"}' stroke-opacity='${dark ? "0.082" : "0.095"}' stroke-width='1.25' stroke-linecap='round' stroke-linejoin='round'><g transform='translate(18 24) rotate(-18)'><path d='M0 5h29v19H0zM8 5l3-4h7l3 4M4 9h2'/><circle cx='15' cy='14' r='6'/></g><path d='M70 12q-6 12 6 18q-14 5-16-8q-1-8 10-10M93 16l4 4m0-4-4 4M134 8l3 8 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1zM169 29l20-11-4 21-8-6-3 4v-6l10-9m-10 9-5-2'/><path d='M6 70l11 4m-9-11 8 4m12 7 6-15 12 3-6 16'/><circle cx='24' cy='74' r='3.5'/><circle cx='36' cy='78' r='3.5'/><path d='M69 47q10-9 20 0q8 8 0 16q-6 5-14 3l-8 4 2-8q-7-7 0-15M74 54h10m-10 5h6M116 51q9 4 10 14q-12 0-10-14M126 65q3-12 15-11-2 10-15 11v9M166 61a9 9 0 1 1-3 17a9 9 0 0 1 3-17M162 69h1m6-1h1m-6 5q3 2 6-1'/><path d='M14 104l3-5m-4 1 5 3M48 97q15-7 21 6l-15 11zM51 102l10-2M87 93l23 6-4 17-23-6zM87 93l9 12 14-6M142 100l3-4m3 5-4 2M158 113l9-14 6 9 7-11 11 16z'/><path d='M15 145h21l-2 11q-9 7-17 0zM36 147q11-2 5 5l-6 1M20 139q4-2 2-6m5 7q4-3 2-7M65 147l6-7 6 7-6 7zM104 144c-11-8-14 4-9 9l9 8 10-8c6-7-3-16-10-9zM136 138q9-10 15 0t-11 16q-10-8-4-16'/><circle cx='143' cy='142' r='3'/><circle cx='179' cy='148' r='3'/><path d='M9 186h8m-4-4v8M49 177l18 4-3 14-18-4zM49 180l15 4M90 187l5 3 7-8M124 181q6-4 10 0t10 0m-20 6q6-4 10 0t10 0M164 187l11-15 6 4-11 15-7 3zM173 176l5 4'/><circle cx='58' cy='123' r='2'/><circle cx='111' cy='30' r='2'/><circle cx='192' cy='46' r='2'/></g></g></defs>`,
  );
  for (let y = 60; y < page.h; y += 206)
    for (let x = 0; x < page.w; x += 200) page.ops.push(`<use href="#wall" x="${x}" y="${y}"/>`);
}
// The chat renderer consumes only prepared records. It never reads DOM text,
// grabs the screen or infers an outgoing sender from the order of replies.
async function renderChatPages(input: SvgRenderInput): Promise<SvgRenderResult> {
  const started = Date.now();
  const { doc, messages, options, entriesById } = input;
  const { pageWidth: w, pageHeight: h } = options;
  if (w < 300 || h < 400) throw new Error("Choose a larger page for the chat layout.");
  const dark = options.theme === "dark";
  const p = paletteFor(options);
  const phone = w < 540;
  const edge = phone ? 14 : Math.round(w * 0.065);
  const maxWidth = Math.min(620, Math.floor((w - 2 * edge) * (phone ? 0.87 : 0.82)));
  const size = phone ? 15.5 : 15;
  const lh = 21;
  const textFont = (px: number, bold = false) => `${bold ? 600 : 400} ${px}px ${BODY_FONT}`;
  function measure(str: string, px: number, bold = false) {
    const c = ctx();
    c.font = textFont(px, bold);
    return Math.ceil(c.measureText(str).width);
  }
  const colors = dark
    ? ["#53bdeb", "#ffbc6d", "#a8a9ff", "#ff8fa5", "#80d7a1", "#4fdac5", "#fba18d", "#d0dd73"]
    : ACCENTS;
  const accents = new Map(doc.participants.map((x, i) => [x.id, colors[i % colors.length]]));
  const title = exportTitle(doc, options);
  const names = wrapText(title, textFont(16, true), w - 84);
  const initials = title
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toUpperCase();
  const top = 72,
    bottom = h - 35;
  const builders: PageBuilder[] = [];
  let page: PageBuilder,
    y = top;
  let previous = "";
  function newPage() {
    page = new PageBuilder(builders.length, w, h, p, true);
    builders.push(page);
    y = top;
    previous = "";
    drawWallpaper(page, dark);
    page.rect(0, 0, w, 59, dark ? "#202c33" : "#fff");
    page.line(0, 59, w, 59, p.rule);
    page.rect(14, 10, 39, 39, dark ? "#165948" : "#d5f4e6", 20);
    page.text(33.5, 35, initials, 15, 600, dark ? "#b1f4d9" : "#116a57", "middle");
    page.text(64, 25, names[0] + (names.length > 1 ? "…" : ""), 16, 600, p.text);
    page.text(
      64,
      44,
      `${doc.kind === "group" ? "Group chat" : "Chat"} · ${messages.length.toLocaleString()} ${messages.length === 1 ? "record" : "records"}${doc.historyScope === "partial" ? " · Partial history" : ""}`,
      12,
      400,
      p.meta,
    );
    return page;
  }
  function ensure(height: number) {
    if (y + height > bottom) newPage();
  }
  function chip(value: string, day = false) {
    const lines = wrapText(value, textFont(12, day), w - 2 * edge - 34);
    const step = Math.max(1, Math.floor((bottom - top - 20) / 17));
    for (let at = 0; at < lines.length; at += step) {
      const v = lines.slice(at, at + step);
      const width = Math.max(...v.map((l) => measure(l, 12, day))) + 24;
      const height = v.length * 17 + 10;
      ensure(height + (day ? 64 : 0));
      page.rect((w - width) / 2, y + 1, width, height, p.rule, 8);
      page.rect((w - width) / 2, y, width, height, p.chip, 8);
      v.forEach((line, i) =>
        page.text(w / 2, y + 17 + i * 17, line, 12, day ? 600 : 400, day ? p.text : p.meta, "middle"),
      );
      y += height + 9;
    }
    previous = "";
  }
  page = newPage();
  if (names.length > 1) chip(title);
  const header = exportHeader(options);
  if (header) chip(header);
  let lastDay = "",
    embeddedMedia = 0;
  const skippedMedia: string[] = [];
  for (const [index, m] of messages.entries()) {
    if (input.shouldCancel?.()) throw new Error("Export cancelled");
    if (index % 25 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    const day = m.timestampIso?.slice(0, 10) ?? "";
    if (day && day !== lastDay) chip(formatDayLabel(day), true);
    lastDay = day;
    const clock = m.timestampIso?.slice(11, 16) || m.rawTimestamp || "";
    if (m.isSystemEvent && !m.senderName && !m.attachments.length) {
      chip([m.body || "System event", clock].filter(Boolean).join(" · "));
    } else {
      const mine = !!options.meId && m.senderId === options.meId;
      const sender = m.senderName || m.systemActor || "";
      const senderKey = m.senderId || sender;
      const fill = mine ? p.bubbleOut : p.bubbleIn;
      const muted = dark ? (mine ? "#b5ded4" : "#aebac1") : mine ? "#517362" : "#667781";
      const color = accents.get(senderKey) ?? colors[0];
      const left = (bw: number) => (mine ? w - edge - bw : edge);
      const showAuthor = !!sender && !mine && (doc.kind !== "direct" || !options.meId);
      const bubble = (x: number, bw: number, bh: number, tail: boolean) => {
        page.rect(x, y + 1, bw, bh, dark ? "#080f14" : "#dcd7cf", 9);
        page.rect(x, y, bw, bh, fill, 9);
        if (tail)
          page.path(
            mine ? "M-10 0H5 Q9 0 6 4L-1 12H-10Z" : "M10 0H-5 Q-9 0-6 4L1 12H10Z",
            fill,
            `translate(${mine ? x + bw : x} ${y})`,
          );
      };
      const author = (bw: number) => {
        const name = showAuthor && previous !== senderKey ? sender : "";
        const names = name ? wrapText(name, textFont(13, true), bw - 20) : [];
        if (names.length > 2) {
          chip(name);
          return [];
        }
        return names;
      };
      // Tall images stay narrow. Captions, excluded files and oversize assets
      // are kept in the adjacent text bubble in transcript order.
      const lines: string[] = [];
      for (const [ai, a] of m.attachments.entries()) {
        const entry = a.entryId ? entriesById.get(a.entryId) : undefined;
        const label = a.linkedFilename || a.filename || a.category;
        const eligible =
          !a.redacted &&
          entry &&
          a.status === "matched" &&
          mediaAllowed(a, options) &&
          !entry.flags.includes("active-content");
        const preview =
          eligible && options.snapshotMedia && (a.category === "video" || a.category === "audio")
            ? await snapshotMedia(entry, input.shouldCancel)
            : null;
        const final = ai === m.attachments.length - 1 && !m.body && !lines.length;
        if (preview?.kind === "audio") {
          ensure(112);
          const bw = Math.min(maxWidth, 292),
            x = left(bw);
          const name = author(bw);
          const extra = name.length * 17;
          ensure(extra + 66);
          bubble(x, bw, extra + 66, previous !== senderKey);
          name.forEach((line, j) => page.text(x + 10, y + 17 + j * 17, line, 13, 600, color));
          const by = y + extra;
          const ink = dark ? "#74daca" : "#187862";
          drawGlyph(page, "video", x + 14, by + 15, muted);
          const peak = Math.max(...preview.bars, 0.01);
          const gap = (bw - 58) / preview.bars.length;
          preview.bars.forEach((v, i) => {
            const amplitude = (26 * v) / peak;
            page.rect(x + 45 + i * gap, by + 25 - amplitude / 2, gap * 0.65, amplitude, ink, 1);
          });
          page.text(x + 44, by + 55, `Audio · ${preview.duration}`, 11, 400, muted);
          if (final) page.text(x + bw - 10, by + 55, clock, 11, 400, muted, "end");
          y += extra + 71;
          previous = senderKey;
          continue;
        }
        const url =
          preview?.kind === "video"
            ? preview.url
            : eligible && entry.mime?.startsWith("image/")
              ? await registry.getDataUrl(entry)
              : null;
        if (!url) {
          skippedMedia.push(label);
          lines.push(
            `${label} · ${a.redacted ? "Removed" : linkLabel(a) || (a.status === "matched" ? "Reference only" : a.status)}`,
          );
          continue;
        }
        const dims = await imageSize(url);
        if (!dims || !dims.width || !dims.height)
          throw new Error("Could not decode an image. Exclude it or use ZIP to preserve the original.");
        const sticker = a.category === "sticker";
        const factor = Math.min(
          (sticker ? 128 : Math.min(maxWidth - 6, 332)) / dims.width,
          (sticker ? 128 : Math.min(418, bottom - top - 76)) / dims.height,
        );
        const iw = Math.max(1, dims.width * factor),
          ih = Math.max(1, dims.height * factor);
        const bw = iw + (sticker ? 0 : 6),
          x = left(bw);
        const badge = measure(clock, 11) + 14;
        const overlay = !sticker && iw > badge + 12 && ih >= 40;
        ensure(ih + 50 + (final && !overlay ? 25 : 0));
        if (showAuthor && previous !== senderKey && (sticker || iw < 105)) chip(sender);
        const name = sticker || iw < 105 ? [] : author(bw);
        ensure(ih + 50 + (final && !overlay ? 25 : 0));
        const extra = name.length * 17 + (name.length ? 5 : 0);
        if (!sticker) bubble(x, bw, ih + extra + 6, previous !== senderKey);
        name.forEach((line, j) => page.text(x + 9, y + 17 + j * 17, line, 13, 600, color));
        const inset = sticker ? 0 : 3;
        page.image(x + inset, y + inset + extra, iw, ih, url, sticker ? 0 : 7);
        if (preview?.kind === "video") {
          if (iw > 64 && ih > 64) {
            const cx = x + bw / 2,
              cy = y + extra + ih / 2 + inset;
            page.ops.push(`<circle cx="${round(cx)}" cy="${round(cy)}" r="23" fill="#0b141a" opacity=".65"/>`);
            drawGlyph(page, "video", cx - 6, cy - 10, "#ffffff");
            if (iw > 150 && preview.duration) {
              page.rect(x + 9, y + extra + ih - 23, 47, 20, "#0b141a", 8);
              page.text(x + 32, y + extra + ih - 9, preview.duration, 11, 500, "#fff", "middle");
            }
          }
        } else embeddedMedia++;
        y += ih + extra + inset * 2;
        if (final && clock) {
          const bx = mine ? w - edge - badge : Math.max(edge, x + bw - badge);
          if (overlay) {
            page.ops.push('<g opacity="0.62">');
            page.rect(bx - 9, y - 29, badge, 20, "#0b141a", 9);
            page.ops.push("</g>");
            page.text(bx + badge - 16, y - 15, clock, 11, 400, "#fff", "end");
          } else {
            page.rect(bx, y + 2, badge, 20, fill, 9);
            page.text(bx + badge - 7, y + 16, clock, 11, 400, muted, "end");
            y += 22;
          }
        }
        previous = senderKey;
        y += 5;
      }
      if (m.body) lines.push(m.body);
      if (lines.length || !m.attachments.length) {
        const body = wrapText(lines.join("\n"), textFont(size), maxWidth - 20);
        let at = 0;
        while (at < body.length) {
          const step = Math.max(1, Math.floor((bottom - top - 68) / lh));
          const chunk = body.slice(at, at + step);
          const last = at + chunk.length === body.length;
          const stamp = last ? clock : "continued";
          const stampWidth = measure(stamp, 11) + 11;
          const end = chunk.at(-1) ?? "";
          const rtl = /^[^\p{L}]*[\u0590-\u08ff]/u;
          const run = measure(end, size) + stampWidth;
          const wrapStamp = !!stamp && (rtl.test(end) || run > maxWidth - 22);
          const bh = chunk.length * lh + 11 + (wrapStamp ? 15 : 0);
          ensure(bh + (showAuthor && (!previous || previous !== senderKey) ? 39 : 0));
          const name = author(maxWidth);
          ensure(bh + 17 * name.length);
          const bw = Math.min(
            maxWidth,
            22 +
              Math.max(
                stampWidth,
                wrapStamp ? 0 : run,
                ...chunk.map((l) => measure(l, size)),
                ...name.map((l) => measure(l, 13, true)),
              ),
          );
          const x = left(bw);
          const height = bh + 17 * name.length;
          bubble(x, bw, height, previous !== senderKey);
          name.forEach((l, i) => page.text(x + 10, y + 17 + i * 17, l, 13, 600, color));
          chunk.forEach((l, i) =>
            page.text(
              rtl.test(l) ? x + bw - 10 : x + 10,
              y + 21 + i * lh + name.length * 17,
              l,
              size,
              400,
              p.text,
              rtl.test(l) ? "end" : "start",
            ),
          );
          page.text(x + bw - 9, y + height - 7, stamp, 11, 400, muted, "end");
          y += height + 5;
          previous = senderKey;
          at += chunk.length;
        }
      }
    }
    input.onProgress?.(builders.length, index + 1, messages.length);
  }
  return {
    pages: builders.map((b) => ({
      svg: b.toSvg(builders.length, options.pageNumbers),
      width: w,
      height: h,
      index: b.index,
    })),
    embeddedMedia,
    skippedMedia,
    layoutMs: Date.now() - started,
  };
}
