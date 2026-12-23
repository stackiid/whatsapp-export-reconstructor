import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Guards the visual system documented in docs/UI_DESIGN_SYSTEM.md.
 * It scans screen/component source for values that would reintroduce the
 * inconsistencies the redesign removed (arbitrary font sizes, icon sizes,
 * heavy weights, off-palette hex colours, brand-coloured fills).
 */
const FONT_SIZES = new Set([12, 14, 16, 20]);
const ICON_SIZES = new Set([12, 16, 20, 24, 32]);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "core" ? [] : sourceFiles(full);
    return entry.name.endsWith(".tsx") && entry.name !== "icons.tsx" ? [full] : [];
  });
}

const files = sourceFiles(path.resolve(process.cwd(), "src"));
const read = (file: string) => fs.readFileSync(file, "utf8");
const offenders = (pattern: RegExp, ok: (m: RegExpMatchArray) => boolean = () => false) => {
  const found: string[] = [];
  for (const file of files) {
    for (const m of read(file).matchAll(pattern)) if (!ok(m)) found.push(`${path.relative(process.cwd(), file)}: ${m[0]}`);
  }
  return found;
};

describe("design consistency", () => {
  it("uses only the four-step UI type scale", () => {
    expect(offenders(/text-\[([0-9.]+)px\]/g, (m) => FONT_SIZES.has(Number(m[1])))).toEqual([]);
  });

  it("uses only the icon size scale", () => {
    expect(offenders(/<Icon[A-Za-z]+ [^>]*?size=\{([0-9]+)\}/g, (m) => ICON_SIZES.has(Number(m[1])))).toEqual([]);
  });

  it("uses semibold for emphasis, never bold or heavier", () => {
    expect(offenders(/\bfont-(?:bold|extrabold|black)\b/g)).toEqual([]);
  });

  it("takes colours from tokens, not hard-coded hex values", () => {
    expect(offenders(/\[#[0-9a-fA-F]{3,8}\]/g)).toEqual([]);
  });

  it("fills with the action colour; the text-safe brand colour is for text and borders", () => {
    expect(offenders(/bg-\[var\(--brand\)\]/g)).toEqual([]);
    expect(offenders(/text-\[var\(--on-brand\)\]/g)).toEqual([]);
  });

  it("uses the shared container width", () => {
    expect(offenders(/max-w-\[(?:1080|1180)px\]/g)).toEqual([]);
  });
});
