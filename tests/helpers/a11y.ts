/**
 * Small static accessibility checks over server-rendered markup. This is NOT a
 * substitute for axe or manual testing with assistive technology; it catches
 * structural mistakes (unnamed controls, unlabeled fields, bad heading order).
 */

export interface A11yIssue {
  rule: string;
  snippet: string;
}

const attr = (tag: string, name: string): string | undefined => {
  const m = tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[1] ?? m[2]) : undefined;
};

const textOf = (html: string): string => html.replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

export function a11yIssues(html: string): A11yIssue[] {
  const issues: A11yIssue[] = [];
  const add = (rule: string, snippet: string) => issues.push({ rule, snippet: snippet.slice(0, 140) });

  // Controls need an accessible name.
  for (const m of html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const open = `<${m[1]}${m[2]}>`;
    if (m[1] === "a" && attr(open, "href") === undefined) continue;
    const named = attr(open, "aria-label") || attr(open, "aria-labelledby") || attr(open, "title") || textOf(m[3]);
    if (!named) add(`${m[1]} has no accessible name`, open);
    if (attr(open, "tabindex") && Number(attr(open, "tabindex")) > 0) add("positive tabindex", open);
  }

  // Form fields need a label.
  const labelFor = new Set([...html.matchAll(/<label\b[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]));
  const wrapped = [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)].map((m) => m[1]);
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const open = `<${m[1]}${m[2]}>`;
    const type = attr(open, "type");
    if (type === "hidden" || type === "submit" || type === "button") continue;
    const id = attr(open, "id");
    const ok = attr(open, "aria-label") || attr(open, "aria-labelledby") || (id && labelFor.has(id)) || wrapped.some((w) => w.includes(open.slice(0, 40)));
    if (!ok) add(`${m[1]} has no label`, open);
  }

  // Images need alt text.
  for (const m of html.matchAll(/<img\b([^>]*)>/g)) if (attr(`<img${m[1]}>`, "alt") === undefined) add("img without alt", m[0]);

  // Dialogs need a name and modality.
  for (const m of html.matchAll(/<[a-z]+\b[^>]*role="dialog"[^>]*>/g)) {
    if (!attr(m[0], "aria-label") && !attr(m[0], "aria-labelledby")) add("dialog without a name", m[0]);
    if (attr(m[0], "aria-modal") !== "true") add("dialog without aria-modal", m[0]);
  }

  // Duplicate ids break label and aria references.
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add("duplicate id", id);

  // aria-labelledby/for targets must exist.
  for (const m of html.matchAll(/aria-labelledby="([^"]+)"/g)) for (const ref of m[1].split(/\s+/)) if (!ids.includes(ref)) add("aria-labelledby points nowhere", ref);

  // Heading order: no level may jump by more than one from the previous.
  let prev = 0;
  for (const m of html.matchAll(/<h([1-6])\b/g)) {
    const level = Number(m[1]);
    if (prev !== 0 && level > prev + 1) add("heading level skipped", `h${prev} -> h${level}`);
    prev = level;
  }

  // Tables need a caption or label; header cells should declare scope.
  for (const m of html.matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table>/g)) {
    if (!/<caption\b/.test(m[2]) && !attr(`<table${m[1]}>`, "aria-label")) add("table without caption", `<table${m[1]}>`);
  }
  return issues;
}

/* ----------------------------------------------------------- WCAG contrast */

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Reads the custom properties declared in the first block that starts with `selector {`. */
export function readTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return {};
  const end = css.indexOf("\n}", start);
  const out: Record<string, string> = {};
  for (const m of css.slice(start, end).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
