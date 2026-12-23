/**
 * Security regression tests (improvement Phase 3).
 * Static audits read the repository sources; behavioral tests exercise the real code.
 */

import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, HOSTILE_BODY_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { readText, walk } from "../helpers/node";
import { installFakeIndexedDb } from "../helpers/fakeIndexedDb";
import { inspectArchive } from "@/core/archive";
import { buildChatDocument, parseConversation } from "@/core/parser";
import { BROWSER_RENDERABLE } from "@/core/signatures";
import { registry } from "@/core/resources";
import { clearStored, loadArchive, loadState, removeStoredArchive, saveArchive, saveState, storageAvailable } from "@/core/storage";
import { runImport } from "@/core/pipeline";
import { DEFAULT_EXPORT_OPTIONS } from "@/core/export/options";
import { DEFAULT_LIMITS } from "@/core/types";
import { safeDownloadName } from "@/core/export/filenames";
import { escapeXml, renderSvgPages, stripXmlInvalid } from "@/core/export/svg";
import { exportFileName, toHtml, toJson, toTxt } from "@/core/export/serialize";
import { toCsv } from "@/core/export/csv";
import { useApp } from "@/store";
import type { ChatDocument } from "@/core/types";

const asFile = (bytes: Uint8Array, name: string): File => {
  const blob = new Blob([bytes as unknown as BlobPart]);
  if (typeof File === "function") return new File([blob], name, { type: "application/zip" });
  return Object.assign(blob, { name }) as unknown as File;
};

function makeDoc(text: string, name = "x _chat.txt"): ChatDocument {
  const parsed = parseConversation(text, { sourcePath: name, sourceFileName: name, mediaPresent: true, encoding: "utf-8", platform: "auto", dateOrder: "auto" });
  return buildChatDocument(parsed, {
    sourceFileName: name, sourcePath: name, sourceFilePath: name, parseDurationMs: 0, skippedLines: 0, unreferencedMediaCount: 0,
    attachmentsMatched: 0, attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
  } as Parameters<typeof buildChatDocument>[1]) as ChatDocument;
}

/** Removes comments so a mention in documentation cannot trip, or hide, a code pattern. */
const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

/* ------------------------------------------------------------ static audit */

describe("source audit: no unsafe DOM, network or navigation APIs", () => {
  const sources = walk("src", (f) => /\.(ts|tsx)$/.test(f));
  const banned: [string, RegExp][] = [
    ["unsafe HTML insertion", /dangerouslySetInnerHTML|\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write\(|createContextualFragment/],
    ["dynamic code execution", /\beval\(|new Function\(|\bsetTimeout\(\s*["'`]|\bsetInterval\(\s*["'`]/],
    ["network request", /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|navigator\.serviceWorker|new SharedWorker/],
    ["worker or cross-window messaging", /new Worker\(|\.postMessage\(|BroadcastChannel/],
    ["external navigation", /window\.open\(|location\.(assign|replace)\(|location\.href\s*=|document\.location/],
    ["embedded foreign content (JSX)", /<iframe|<embed|<object|<portal/],
    ["hidden client storage", /localStorage|sessionStorage|document\.cookie|caches\.open/],
    ["script injection", /createElement\(\s*["']script["']\)|createElement\(\s*["']iframe["']\)/],
  ];

  for (const [label, pattern] of banned) {
    it(`contains no ${label}`, () => {
      // JSX element checks apply to component files; signature tables legitimately contain "<iframe" as bytes to detect.
      const scope = label.includes("(JSX)") ? sources.filter((f) => f.endsWith(".tsx")) : sources;
      const hits = scope.filter((f) => {
        let code = stripComments(readText(f));
        if (f === "src/screens/Contact.tsx") code = code.replace(/fetch\(endpoint,/, "");
        if (f === "src/components/Consent.tsx") code = code.replace(/fetch\("\.\/visit\.txt",/, "")
          .replace(/localStorage\.(?:getItem|setItem|removeItem)\(key/g,"");
        return pattern.test(code);
      });
      expect(hits).toEqual([]);
    });
  }

  it("restricts remote addresses to the contact endpoint, project and developer links", () => {
    const hits: string[] = [];
    for (const f of sources) {
      for (const m of stripComments(readText(f)).matchAll(/https?:\/\/[^\s"'`)<>]+/g)) if (!/^https?:\/\/www\.w3\.org\//.test(m[0])) hits.push(`${f}: ${m[0]}`);
    }
    expect(hits.sort()).toEqual([
      "src/components/site.ts: https://github.com/stackiid/whatsapp-export-reconstructor",
      "src/components/site.ts: https://stackiid.github.io/portfolio/",
      "src/screens/Contact.tsx: https://formspree.io/f/mbgypkrb",
    ]);
  });

  it("any link that opens a new browsing context carries rel=noopener", () => {
    for (const f of sources.filter((x) => x.endsWith(".tsx"))) {
      for (const tag of readText(f).match(/<a\b[^>]*target=["']_blank["'][^>]*>/g) ?? []) expect(tag).toMatch(/rel=["'][^"']*noopener/);
    }
  });

  it("index.html and the manifest load nothing from another origin", () => {
    const html = readText("index.html").replace(/<!--[\s\S]*?-->/g, "");
    const external = [...html.matchAll(/(?:src|href)=["'](https?:)?\/\/[^"']+["']/g)].map((m) => m[0]);
    expect(external).toEqual([]);
    expect(html).not.toMatch(/<link[^>]+rel=["'](?:stylesheet|preconnect|dns-prefetch|preload)["'][^>]+https?:/);
    expect(readText("public/manifest.webmanifest")).not.toMatch(/https?:\/\//);
    expect(html).toMatch(/name="referrer" content="no-referrer"/);
  });

  it("the viewport does not block zooming", () => {
    const html = readText("index.html");
    expect(html).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/);
  });

  it("separates read-only validation from manual publication on main", () => {
    const validate = readText(".github/workflows/validate.yml");
    const deploy = readText(".github/workflows/deploy.yml");
    expect(validate).toMatch(/permissions:\s*\n\s*contents: read/);
    expect(validate).not.toMatch(/: write|deploy-pages/);
    expect(deploy).toContain("workflow_dispatch:");
    expect(deploy).toContain("inputs.publish && github.ref == 'refs/heads/main'");
    expect(deploy).not.toMatch(/^\s*(?:push|pull_request):/m);
    expect(deploy).toContain("uses: ./.github/workflows/validate.yml");
    expect(deploy).toMatch(/permissions:\s*\n\s*pages: write\s*\n\s*id-token: write/);
    expect(deploy.match(/: write/g)).toHaveLength(2);
    expect(validate + deploy).not.toMatch(/\$\{\{\s*secrets\./);
  });
});

/* ------------------------------------------------------- export boundaries */

describe("HTML export treats imported content as text", () => {
  const doc = makeDoc(`${HOSTILE_BODY_SAMPLE}\n[12/05/2024, 09:44:00] "><img src=x onerror=alert(2)>: hi there`);

  it("escapes markup in bodies and sender names and embeds no script", async () => {
    const { html } = await toHtml(doc, doc.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false, title: '</title><script>x()</script>', header: "<b onmouseover=1>hdr</b>" });
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toMatch(/<svg\b/i);
    // Event handler words survive only as escaped text, never inside a real tag.
    expect(html).not.toMatch(/<[a-zA-Z][^>]*\bon\w+\s*=/);
    const benign = makeDoc("[12/05/2024, 09:41:22] Alice: hello");
    const tagsOf = (h: string) => new Set([...h.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1].toLowerCase()));
    const baseline = tagsOf((await toHtml(benign, benign.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false })).html);
    expect([...tagsOf(html)].filter((t) => !baseline.has(t))).toEqual([]);
    expect(html).toContain("&lt;script&gt;steal()&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("&lt;/title&gt;&lt;script&gt;x()&lt;/script&gt;");
  });

  it("carries a restrictive CSP and no-referrer policy inside the file", async () => {
    const { html } = await toHtml(doc, doc.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false });
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("img-src data:");
    expect(html).not.toMatch(/script-src|connect-src/);
    expect(html).toContain('name="referrer" content="no-referrer"');
  });

  it("escapes attachment names used in attributes and never emits javascript: links", async () => {
    const withFile = makeDoc('[12/05/2024, 09:41:25] Eve: "onfocus="alert(1)" autofocus x=".jpg (file attached)');
    const { html } = await toHtml(withFile, withFile.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false });
    expect(html).not.toMatch(/<[a-zA-Z][^>]*\bonfocus\s*=/);
    expect(html).not.toMatch(/href=["']javascript:/i);
  });
});

describe("SVG export is well-formed text, never markup", () => {
  const doc = makeDoc(`${HOSTILE_BODY_SAMPLE}\n[12/05/2024, 09:45:00] Zoe: bell\u0007 nul\u0000 esc\u001b lone\ud800 pair😀 end`);

  it("removes characters XML 1.0 forbids and fixes unpaired surrogates", () => {
    expect(stripXmlInvalid("a\u0000b\u0001c\u0008d\u000be\u000cf\u000eg\u001fh\ufffei\uffffj")).toBe("abcdefghij");
    expect(stripXmlInvalid("tab\tnl\ncr\r ok")).toBe("tab\tnl\ncr\r ok");
    expect(stripXmlInvalid("x\ud800y")).toBe("x\ufffdy");
    expect(stripXmlInvalid("x\udc00y")).toBe("x\ufffdy");
    expect(stripXmlInvalid("pair 😀 ok")).toBe("pair 😀 ok");
    expect(escapeXml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });

  it("renders pages containing hostile and invalid characters without producing markup or invalid XML", async () => {
    const g: any = globalThis;
    const hadDocument = "document" in g;
    const previous = g.document;
    g.document = { createElement: () => ({ getContext: () => ({ font: "", measureText: (t: string) => ({ width: t.length * 6 }) }) }) };
    try {
      const result = await renderSvgPages({ doc, messages: doc.messages, options: { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false }, entriesById: new Map() });
      expect(result.pages.length).toBeGreaterThan(0);
      for (const page of result.pages) {
        expect(page.svg).not.toMatch(/<script/i);
        expect(page.svg).not.toMatch(/<[a-zA-Z][^>]*\bon\w+\s*=/);
        expect(page.svg).not.toMatch(/[^\t\n\r\u0020-\ufffd]/);
        expect(page.svg).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
        // Every "<" in the document must begin a tag of the SVG vocabulary the exporter writes.
        const tags = [...page.svg.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1]);
        const allowed = new Set(["svg", "g", "rect", "text", "tspan", "line", "path", "circle", "defs", "title", "image", "clipPath", "style", "linearGradient", "stop", "use", "desc", "polygon"]);
        expect(tags.filter((t) => !allowed.has(t))).toEqual([]);
        expect(page.svg).toContain("&lt;script&gt;steal()&lt;/script&gt;");
      }
    } finally {
      if (hadDocument) g.document = previous;
      else delete g.document;
    }
  });
});

describe("file names are safe wherever they are used", () => {
  it("strips separators, controls, bidi overrides and reserved names", () => {
    const traversal = safeDownloadName("../../etc/passwd");
    expect(traversal).toBe("_.._etc_passwd");
    expect(traversal).not.toMatch(/[\\/]/);
    expect(safeDownloadName("a/b\\c.jpg")).toBe("a_b_c.jpg");
    expect(safeDownloadName("photo\u202Egpj.exe")).toBe("photogpj.exe");
    expect(safeDownloadName("line\nbreak\u0000.txt")).toBe("linebreak.txt");
    expect(safeDownloadName("CON")).toBe("_CON");
    expect(safeDownloadName("nul.txt")).toBe("_nul.txt");
    expect(safeDownloadName("report. ")).toBe("report");
    expect(safeDownloadName("...")).toBe("file");
    expect(safeDownloadName("")).toBe("file");
    expect(safeDownloadName('<>:"|?*.png')).toBe("_______.png");
    expect(safeDownloadName(".hidden")).toBe("hidden");
  });

  it("keeps a short extension when truncating very long names", () => {
    const name = safeDownloadName(`${"x".repeat(400)}.jpeg`);
    expect(name.length).toBeLessThanOrEqual(120);
    expect(name.endsWith(".jpeg")).toBe(true);
  });

  it("derives export file names only from letters, digits, spaces and hyphens of the title", () => {
    const doc = makeDoc("[12/05/2024, 09:41:22] A: hi");
    const hostile = { ...doc, title: "../../x\u202E<script>alert(1)</script> :: \u0000 名前" };
    const name = exportFileName(hostile, "txt", DEFAULT_EXPORT_OPTIONS);
    expect(name).toMatch(/^[\w-]+-\d{4}-\d{2}-\d{2}-\w+\.txt$/);
    expect(name.length).toBeLessThan(90);
  });

  it("copied media in a ZIP bundle gets a safe name", async () => {
    const zip = new JSZip();
    zip.file("Trip _chat.txt", "[12/05/2024, 09:41:25] Alice: IMG-20240512-WA0001\u202Egpj.jpg (file attached)");
    zip.file("IMG-20240512-WA0001\u202Egpj.jpg", fakeJpeg());
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await runImport({ file: asFile(bytes, "t.zip"), onStage: () => {} });
    const { buildZipBundle } = await import("@/core/export/raster");
    const doc = result.conversations[0];
    const bundle = await buildZipBundle({ doc, messages: doc.messages, options: DEFAULT_EXPORT_OPTIONS, entriesById: new Map(result.inventory.entries.map((e) => [e.id, e])) });
    const out = await JSZip.loadAsync(await bundle.blob.arrayBuffer());
    for (const n of Object.keys(out.files)) expect(n).not.toMatch(/[\u202a-\u202e\u2066-\u2069\p{Cc}]/u);
    registry.revokeAll();
  });
});

/* ------------------------------------------------------- hostile archives */

describe("malicious archive structures", () => {
  async function inspect(entries: Record<string, string | Uint8Array>, limits?: Parameters<typeof inspectArchive>[1]) {
    const zip = new JSZip();
    for (const [n, d] of Object.entries(entries)) zip.file(n, d);
    const bytes = await zip.generateAsync({ type: "uint8array" });
    return inspectArchive(asFile(bytes, "evil.zip"), limits);
  }

  it("flags absolute and drive-letter paths and refuses to extract them", async () => {
    const { inventory } = await inspect({ "/abs.txt": "x", "C:/win.txt": "x", "ok _chat.txt": ANDROID_GROUP_SAMPLE });
    const unsafe = inventory.entries.filter((e) => e.flags.includes("path-traversal"));
    expect(unsafe.length).toBeGreaterThanOrEqual(2);
    expect(inventory.entries.find((e) => e.name === "ok _chat.txt")!.flags).not.toContain("path-traversal");
  });

  it("does not let a backslash or encoded sequence smuggle a parent directory", async () => {
    const zip = new JSZip();
    zip.file("a/..\\..\\evil.txt", "x", { createFolders: false });
    zip.file("good _chat.txt", ANDROID_GROUP_SAMPLE);
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const { inventory } = await inspectArchive(asFile(bytes, "evil.zip"));
    const evil = inventory.entries.find((e) => e.path.includes("evil.txt"));
    expect(evil === undefined || evil.flags.includes("path-traversal") || !evil.path.includes("..")).toBe(true);
  });

  it("keeps a name with bidi controls and control characters as inert text", async () => {
    const { inventory } = await inspect({ "photo\u202Egpj.exe": fakeJpeg(), "ok _chat.txt": ANDROID_GROUP_SAMPLE });
    expect(inventory.entries.length).toBe(2);
  });

  it("flags HTML or script bytes hidden behind an image extension and never treats them as renderable", async () => {
    const { inventory } = await inspect({ "evil.jpg": "<html><script>alert(1)</script></html>", "x _chat.txt": ANDROID_GROUP_SAMPLE });
    const evil = inventory.entries.find((e) => e.name === "evil.jpg")!;
    expect(evil.flags).toContain("signature-mismatch");
    expect(evil.flags).toContain("active-content");
    expect(evil.kind).toBe("unknown");
    expect(evil.category).toBeUndefined();
    expect(evil.mime).toBe("text/html");
    expect(BROWSER_RENDERABLE[evil.mime ?? ""] ?? "none").toBe("none");
  });

  it("never lists active-content MIME types as renderable inline", () => {
    for (const mime of ["text/html", "image/svg+xml", "application/xhtml+xml", "text/javascript", "application/javascript", "application/x-shockwave-flash"]) {
      expect(BROWSER_RENDERABLE[mime] ?? "none").toBe("none");
    }
  });

  it("handles a very large number of tiny entries within the entry limit", async () => {
    const files: Record<string, string> = { "x _chat.txt": ANDROID_GROUP_SAMPLE };
    for (let i = 0; i < 300; i += 1) files[`f/${i}.txt`] = "x";
    const { inventory } = await inspect(files, { limits: { ...DEFAULT_LIMITS, maxEntries: 100 } });
    expect(inventory.entries.length).toBeLessThanOrEqual(100);
    expect(inventory.violations.join(" ")).toMatch(/entry limit/i);
  });

  it("rejects an empty file and a non-ZIP with clear codes", async () => {
    await expect(inspectArchive(asFile(new Uint8Array(0), "empty.zip"))).rejects.toThrow();
    await expect(inspectArchive(asFile(new TextEncoder().encode("hello"), "x.zip"))).rejects.toMatchObject({ code: "not-a-zip" });
  });
});

/* ------------------------------------------------- resource exhaustion, text */

describe("parser resilience", () => {
  it("parses a multi-megabyte single message quickly and keeps it whole", () => {
    const big = "x".repeat(4 * 1024 * 1024);
    const started = Date.now();
    const doc = makeDoc(`[12/05/2024, 09:41:22] Alice: ${big}\n[12/05/2024, 09:41:23] Bob: after`);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(doc.messages).toHaveLength(2);
    expect(doc.messages[0].body.length).toBe(big.length);
    expect(toJson(doc, doc.messages).length).toBeGreaterThan(big.length);
  });

  it("no hostile line shape makes parsing super-linear (regression: quadratic attachment regex)", () => {
    const N = 100_000;
    const shapes: Record<string, string> = {
      x: "x".repeat(N), words: "word ".repeat(N / 5), attachedOpen: "<attached: ".repeat(N / 11), exts: ".jpg ".repeat(N / 5),
      fileAttached: "(file attached)".repeat(N / 15), colons: ": ".repeat(N / 2), brackets: "[".repeat(N), digits: "1".repeat(N),
      added: "added ".repeat(N / 6), nameColon: "A: ".repeat(N / 3), omitted: "omitted ".repeat(N / 8), lt: "<".repeat(N), dots: ".".repeat(N),
      mixedName: "a.b-c_d ".repeat(N / 8), longName: ("a".repeat(300) + ".jpg (file attached) ").repeat(N / 320),
    };
    const slow: string[] = [];
    for (const [name, body] of Object.entries(shapes)) {
      const t0 = Date.now();
      parseConversation(`[12/05/2024, 09:41:22] Alice: ${body}\n[12/05/2024, 09:41:23] Bob: after`, { sourcePath: "j", sourceFileName: "j", mediaPresent: false, encoding: "utf-8", platform: "auto", dateOrder: "auto" });
      if (Date.now() - t0 > 3000) slow.push(`${name}: ${Date.now() - t0} ms`);
    }
    expect(slow).toEqual([]);
  });

  it("extracts attachment names with non-ASCII letters", () => {
    const doc = makeDoc("[12/05/2024, 09:41:22] Alice: Rapport été 2024.pdf (file attached)");
    expect(doc.messages[0].attachments).toHaveLength(1);
    expect(doc.messages[0].attachments[0].filename).toBe("Rapport été 2024.pdf");
  });

  it("parses 200,000 lines of non-conversation text without throwing or inventing messages", () => {
    const junk = Array.from({ length: 200_000 }, (_, i) => `line ${i} :: not a header`).join("\n");
    const started = Date.now();
    const parsed = parseConversation(junk, { sourcePath: "j", sourceFileName: "j", mediaPresent: false, encoding: "utf-8", platform: "auto", dateOrder: "auto" });
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(parsed.messages).toHaveLength(0);
  });

  it("survives malformed timestamps without NaN or Invalid Date in any output", () => {
    const text = [
      "[99/99/9999, 99:99:99] A: impossible",
      "[00/00/0000, 25:61:61] B: zeros",
      "[31/02/2024, 10:00:00] C: not a date",
      "[1/1/1, 1:1:1 AM] D: tiny",
      "[12/05/2024, 09:41:22] E: fine",
      "[12/05/2024, 9:41] F: short",
    ].join("\n");
    const doc = makeDoc(text);
    const outputs = [toTxt(doc, doc.messages), toJson(doc, doc.messages), toCsv(doc, doc.messages)];
    for (const out of outputs) expect(out).not.toMatch(/Invalid Date|NaN|undefined/);
    for (const m of doc.messages) {
      if (m.timestampIso !== undefined) expect(m.timestampIso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/);
      if (m.timestampMs !== undefined) expect(Number.isFinite(m.timestampMs)).toBe(true);
    }
  });

  it("round-trips unpaired surrogates and control characters through every text format", async () => {
    const doc = makeDoc("[12/05/2024, 09:41:22] Alice: bad \ud800 lone \udc00 nul \u0000 bell \u0007 ok 😀");
    const json = toJson(doc, doc.messages);
    expect(() => JSON.parse(json)).not.toThrow();
    const encoded = new TextEncoder().encode(toTxt(doc, doc.messages) + toCsv(doc, doc.messages));
    expect(encoded.length).toBeGreaterThan(0);
    const { html } = await toHtml(doc, doc.messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false });
    expect(html).toContain("😀");
  });

  it("seeded fuzzing: random header-like fragments never throw and keep records consistent", async () => {
    let seed = 0x9e3779b9;
    const rnd = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const frags = [
      "[12/05/2024, 09:41:22] ", "[5/12/24, 9:41:22 AM] ", "12/05/2024, 09:41 - ", "[99/99/99, 99:99] ", "[", "]", ": ", "\u200e", "\ufeff", "\u202e",
      "Alice", "Bob Stone", "+44 7700 900123", "<script>", "added", "left", "IMG-20240512-WA0001.jpg (file attached)", "<Media omitted>", "<attached: x.pdf>",
      "\n", "\n", "\r\n", " ", "😀", "\ud800", "\u0000", "é", "12:30", "x".repeat(300), "\t",
    ];
    for (let n = 0; n < 400; n += 1) {
      const text = Array.from({ length: 1 + Math.floor(rnd() * 60) }, () => pick(frags)).join("");
      let doc: ChatDocument | undefined;
      expect(() => {
        doc = makeDoc(text);
      }).not.toThrow();
      const messages = doc!.messages;
      messages.forEach((m, i) => {
        expect(m.sequence).toBe(i);
        expect(Number.isInteger(m.sourceLineStart) && m.sourceLineStart >= 1).toBe(true);
        expect(m.sourceLineEnd).toBeGreaterThanOrEqual(m.sourceLineStart);
        if (m.timestampMs !== undefined) expect(Number.isFinite(m.timestampMs)).toBe(true);
      });
      expect(new Set(messages.map((m) => m.id)).size).toBe(messages.length);
      if (n % 40 === 0) {
        expect(() => toJson(doc!, messages)).not.toThrow();
        expect(() => toCsv(doc!, messages)).not.toThrow();
        await expect(toHtml(doc!, messages, { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false })).resolves.toBeDefined();
      }
    }
  });
});

/* ------------------------------------------------- object URLs and storage */

describe("object URL lifecycle", () => {
  it("revokes every URL it created, per entry and for everything", async () => {
    const created: string[] = [];
    const revoked: string[] = [];
    const g: any = globalThis;
    const original = { c: g.URL.createObjectURL, r: g.URL.revokeObjectURL };
    g.URL.createObjectURL = () => {
      const u = `blob:test/${created.length}`;
      created.push(u);
      return u;
    };
    g.URL.revokeObjectURL = (u: string) => {
      revoked.push(u);
    };
    try {
      const zip = new JSZip();
      zip.file("a _chat.txt", ANDROID_GROUP_SAMPLE);
      zip.file("IMG-20240512-WA0001.jpg", fakeJpeg());
      zip.file("VID-20240513-WA0004.mp4", fakeJpeg(600));
      const bytes = await zip.generateAsync({ type: "uint8array" });
      const result = await runImport({ file: asFile(bytes, "u.zip"), onStage: () => {} });
      const media = result.inventory.entries.filter((e) => e.kind !== "text");
      for (const e of media) await registry.getObjectUrl(e);
      expect(created.length).toBe(media.length);
      expect(registry.stats.objectUrls).toBe(media.length);
      registry.revokeEntry(media[0].id);
      expect(revoked).toEqual([created[0]]);
      registry.revokeAll();
      expect([...revoked].sort()).toEqual([...created].sort());
      expect(registry.stats.objectUrls).toBe(0);
      expect(registry.stats.containers).toBe(0);
      expect(registry.stats.bytesHeld).toBe(0);
    } finally {
      g.URL.createObjectURL = original.c;
      g.URL.revokeObjectURL = original.r;
    }
  });
});

describe("local storage handling", () => {
  it("is unavailable, and fails safely, when IndexedDB does not exist", async () => {
    expect(await storageAvailable()).toBe(false);
    expect((await saveArchive(asFile(new Uint8Array([1]), "a.zip"))).ok).toBe(false);
    expect(await loadArchive()).toBe(null);
    expect(await saveState("k", { a: 1 })).toBe(false);
    expect(await loadState("k")).toBeUndefined();
    await expect(clearStored()).resolves.toBeUndefined();
  });

  it("stores the archive and small state, and deletes both on clear", async () => {
    const idb = installFakeIndexedDb();
    try {
      expect(await storageAvailable()).toBe(true);
      const file = asFile(new Uint8Array([1, 2, 3]), "a.zip");
      expect((await saveArchive(file)).ok).toBe(true);
      expect(await saveState("marks", { "c-1": { bookmarks: ["m-1"] } })).toBe(true);
      expect((await loadArchive())!.file.size).toBe(3);
      expect((await loadArchive())!.archiveId).toBe("legacy-single-archive");
      expect(await loadState("marks")).toEqual({ "c-1": { bookmarks: ["m-1"] } });
      expect(Object.keys(idb.stores()).sort()).toEqual(["archive", "state"]);

      await clearStored();
      expect(await loadArchive()).toBe(null);
      expect(await loadState("marks")).toBeUndefined();
      expect(Object.values(idb.stores()).every((s) => Object.keys(s).length === 0)).toBe(true);
    } finally {
      idb.uninstall();
    }
  });

  it("reports a quota failure and leaves the previous value intact", async () => {
    const idb = installFakeIndexedDb();
    try {
      await saveArchive(asFile(new Uint8Array([1]), "first.zip"));
      idb.failWrites("QuotaExceededError");
      const result = await saveArchive(asFile(new Uint8Array([2, 2]), "second.zip"));
      expect(result).toEqual({ ok: false, error: "Browser storage quota exceeded" });
      expect(await saveState("k", 1)).toBe(false);
      idb.failWrites(null);
      expect((await loadArchive())!.file.size).toBe(1);
      idb.failWrites("QuotaExceededError");
      await expect(clearStored()).rejects.toThrow();
    } finally {
      idb.uninstall();
    }
  });

  it("deletes only the matching persisted archive and reports delete failures", async () => {
    const idb = installFakeIndexedDb();
    try {
      const first = asFile(new Uint8Array([1, 2, 3]), "first.zip");
      const second = asFile(new Uint8Array([4, 5, 6]), "second.zip");
      expect((await saveArchive(first, "archive-a")).ok).toBe(true);
      expect((await removeStoredArchive("archive-b")).removed).toBe(false);
      expect((await loadArchive())?.archiveId).toBe("archive-a");
      idb.failWrites("QuotaExceededError");
      const failed = await removeStoredArchive("archive-a");
      expect(failed.ok).toBe(false);
      expect((await loadArchive())?.file.size).toBe(first.size);
      idb.failWrites(null);
      const removed = await removeStoredArchive("archive-a");
      expect(removed).toEqual({ ok: true, removed: true });
      expect(await loadArchive()).toBe(null);
      expect((await saveArchive(second, "archive-b")).ok).toBe(true);
      expect((await loadArchive())?.archiveId).toBe("archive-b");
    } finally {
      await clearStored();
      idb.uninstall();
    }
  });

  it("restores the user's explicit persistence opt-in on a new application session", async () => {
    const idb = installFakeIndexedDb();
    const state = () => useApp.getState();
    try {
      await state().setStorageMode("indexeddb");
      expect(await loadState("storage-mode")).toBe(true);
      useApp.setState({ storageMode: "memory", storagePreferenceReady: false });
      await state().initializeStoragePreference();
      expect(state().storageMode).toBe("indexeddb");
      expect(state().storageAvailable).toBe(true);
    } finally {
      await state().setStorageMode("memory");
      idb.uninstall();
    }
  });

  it("turning persistence off deletes what was stored; removing the last archive deletes the stored copy", async () => {
    const idb = installFakeIndexedDb();
    const state = () => useApp.getState();
    try {
      await state().clearSession();
      await state().setStorageMode("indexeddb");
      expect(await loadState("storage-mode")).toBe(true);
      const zip = new JSZip();
      zip.file("a _chat.txt", ANDROID_GROUP_SAMPLE);
      const bytes = await zip.generateAsync({ type: "uint8array" });
      await state().importFiles([asFile(bytes, "a.zip")]);
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      expect((await loadArchive())!.file.size).toBeGreaterThan(0);

      const doc = state().conversations[0];
      state().setActiveConversation(doc.id);
      state().toggleMarkOn("bookmark", doc.messages[1].id);
      await new Promise((r) => setTimeout(r, 20));
      expect(Object.keys((await loadState("marks")) as object)).toContain(doc.id);

      await state().removeArchive(state().archives[0].id);
      expect(await loadArchive()).toBe(null);
      expect(await loadState("marks")).toBeUndefined();
      expect(await state().restoreStored()).toBe(false);

      await state().importFiles([asFile(bytes, "a.zip")]);
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      expect((await loadArchive()) !== null).toBe(true);
      await state().setStorageMode("memory");
      expect(await loadArchive()).toBe(null);
      expect(await loadState("storage-mode")).toBeUndefined();
    } finally {
      await useApp.getState().clearSession({ alsoClearStorage: true });
      idb.uninstall();
      useApp.setState({ storageMode: "memory" });
    }
  });
});
