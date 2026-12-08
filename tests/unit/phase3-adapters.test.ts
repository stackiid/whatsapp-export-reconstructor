import { describe, expect, it } from "vitest";
import { adaptersPendingLegalReview, listAdapters, listVerifiedAdapters, registerAdapter, selectAdapter, supportedPlatformLabels, unregisterAdapter, validateAdapter } from "@/core/adapters/registry";
import { whatsappAdapter } from "@/core/adapters/whatsapp";
import type { AdapterReview, PlatformAdapter } from "@/core/adapters/contracts";
import type { ArchiveEntry } from "@/core/types";
import { exists, readText, walk } from "../helpers/node";

const review = (over: Partial<AdapterReview> = {}): AdapterReview => ({
  sampleFormatDocumentation: { ref: "docs/x.md", summary: "s" },
  legalAndTermsReview: { ref: "docs/x.md", summary: "s", reviewedBy: "Maintainer", reviewedOn: "2026-01-01" },
  deterministicDetection: { ref: "tests/x.ts", summary: "s" },
  parserSpecification: { ref: "docs/x.md", summary: "s" },
  normalizationMapping: { ref: "docs/x.md", summary: "s" },
  unsupportedFieldBehavior: { ref: "docs/x.md", summary: "s" },
  privacyReview: { ref: "docs/x.md", summary: "s" },
  securityReview: { ref: "docs/x.md", summary: "s" },
  unitFixtures: { ref: "tests/x.ts", summary: "s" },
  regressionTests: { ref: "tests/x.ts", summary: "s" },
  compatibilityReport: { ref: "docs/x.md", summary: "s" },
  ...over,
});

const adapter = (over: Partial<PlatformAdapter> = {}): PlatformAdapter => ({
  id: "sample-platform",
  label: "Sample",
  version: "1.2.3",
  status: "experimental",
  review: review(),
  scoreTextEntry: (entry) => ({ entry, score: 0, reasons: [] }),
  sampleRecognition: () => ({ hits: 0, samples: 0 }),
  parse: (input) => whatsappAdapter.parse(input),
  ...over,
});

const entry = (path: string, over: Partial<ArchiveEntry> = {}): ArchiveEntry => {
  const name = path.split("/").pop()!;
  return { id: path, path, name, extension: name.split(".").pop() ?? "", depth: 0, containerPath: "", kind: "text", signatureVerified: true, compressedSize: 100, uncompressedSize: 5000, flags: [], ...over };
};

describe("adapter registration requirements", () => {
  it("accepts a complete record", () => {
    expect(validateAdapter(adapter())).toEqual([]);
  });

  it("names every missing review item", () => {
    const bad = adapter({ review: review({ privacyReview: { ref: "", summary: "" }, securityReview: undefined as never, compatibilityReport: { ref: "x", summary: " " } }) });
    const errors = validateAdapter(bad);
    expect(errors.some((e) => e.includes("review.privacyReview"))).toBe(true);
    expect(errors.some((e) => e.includes("review.securityReview"))).toBe(true);
    expect(errors.some((e) => e.includes("review.compatibilityReport"))).toBe(true);
    expect(validateAdapter(adapter({ review: undefined as never }))).toContain("review record is required");
  });

  it("checks id, version, status and required functions", () => {
    expect(validateAdapter(adapter({ id: "Bad Id" })).join()).toMatch(/id must be/);
    expect(validateAdapter(adapter({ version: "1.0" })).join()).toMatch(/semantic version/);
    expect(validateAdapter(adapter({ status: "supported" as never })).join()).toMatch(/status must be/);
    expect(validateAdapter(adapter({ parse: undefined as never })).join()).toMatch(/parse must be a function/);
    expect(validateAdapter(adapter({ label: " " })).join()).toMatch(/label is required/);
  });

  it("requires a confirmed legal and terms review for a verified adapter", () => {
    const pending = review({ legalAndTermsReview: { ref: "x", summary: "s", reviewedBy: "Pending", reviewedOn: "pending" } });
    expect(validateAdapter(adapter({ status: "verified", review: pending })).join()).toMatch(/confirmed legal and terms review/);
    expect(validateAdapter(adapter({ status: "experimental", review: pending }))).toEqual([]);
    expect(validateAdapter(adapter({ review: review({ legalAndTermsReview: { ref: "x", summary: "s", reviewedBy: "", reviewedOn: "yesterday" } }) })).join()).toMatch(/reviewedBy and reviewedOn/);
  });

  it("registerAdapter refuses an incomplete adapter and never registers it", () => {
    expect(() => registerAdapter(adapter({ review: review({ unitFixtures: { ref: "", summary: "" } }) }))).toThrow(/rejected/);
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
  });

  it("an experimental adapter registers but is never listed as supported", () => {
    registerAdapter(adapter());
    try {
      expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp", "sample-platform"]);
      expect(listVerifiedAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
      expect(supportedPlatformLabels()).toEqual(["WhatsApp"]);
    } finally {
      unregisterAdapter("sample-platform");
    }
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
  });
});

describe("WhatsApp is the only verified adapter", () => {
  it("is the single registered and single verified adapter", () => {
    expect(listAdapters().map((a) => a.id)).toEqual(["whatsapp"]);
    expect(supportedPlatformLabels()).toEqual(["WhatsApp"]);
    expect(validateAdapter(whatsappAdapter).filter((e) => !/confirmed legal/.test(e))).toEqual([]);
  });

  it("does not hide that its terms-of-use sign-off is still pending", () => {
    expect(adaptersPendingLegalReview()).toEqual(["whatsapp"]);
    expect(whatsappAdapter.review.legalAndTermsReview.reviewedBy).toMatch(/Pending/);
  });

  it("every review reference points at a file that exists in the repository", () => {
    for (const [key, item] of Object.entries(whatsappAdapter.review)) {
      expect(exists((item as { ref: string }).ref)).toBe(true);
      expect(key.length).toBeGreaterThan(0);
    }
  });

  it("its adapter document covers the eleven required items", () => {
    const doc = readText("docs/adapters/whatsapp.md");
    for (const heading of [
      "Sample format documentation", "Legal and terms-of-use review", "Deterministic detection", "Parser specification", "Normalization mapping",
      "Unsupported-field behavior", "Privacy review", "Security review", "Unit fixtures", "Regression tests", "Compatibility report",
    ]) expect(doc).toContain(`## ${heading}`);
  });
});

describe("deterministic adapter selection", () => {
  const entries = [
    entry("a/Chat one _chat.txt"),
    entry("b/Chat two _chat.txt"),
    entry("c/notes.txt"),
    entry("photo.jpg", { kind: "media", extension: "jpg" }),
    entry("evil/_chat.txt", { flags: ["path-traversal"] }),
  ];

  it("returns the same adapter and candidate order for any entry order", () => {
    const base = selectAdapter(entries)!;
    for (const shuffled of [[...entries].reverse(), [entries[2], entries[0], entries[4], entries[1], entries[3]]]) {
      const other = selectAdapter(shuffled)!;
      expect(other.adapter.id).toBe(base.adapter.id);
      expect(other.candidates.map((c) => c.entry.path)).toEqual(base.candidates.map((c) => c.entry.path));
    }
  });

  it("breaks score ties by path and never selects unsafe entries", () => {
    const sel = selectAdapter(entries)!;
    const tied = sel.candidates.filter((c) => c.score === sel.candidates[0].score).map((c) => c.entry.path);
    expect([...tied].sort()).toEqual(tied);
    expect(sel.candidates.some((c) => c.entry.flags.includes("path-traversal"))).toBe(false);
  });

  it("scoring is a pure function of the entry", () => {
    const e = entry("x/Trip _chat.txt");
    expect(JSON.stringify(whatsappAdapter.scoreTextEntry(e))).toBe(JSON.stringify(whatsappAdapter.scoreTextEntry({ ...e })));
  });
});

describe("generic UI stays platform-neutral", () => {
  const files = [...walk("src/screens"), ...walk("src/components")].filter((f) => /\.tsx?$/.test(f));

  it("generic UI files never import an adapter implementation or the parser", () => {
    for (const f of files) {
      const text = readText(f);
      expect(text).not.toMatch(/core\/adapters\/whatsapp/);
      expect(text).not.toMatch(/from "@\/core\/parser"/);
      expect(text).not.toMatch(/from "@\/core\/tokenizer"/);
    }
  });

  it("no other messaging platform is named as supported anywhere in the interface or metadata", () => {
    const others = /\b(instagram|discord|telegram|signal|messenger|imessage|wechat|line app|viber|slack|teams)\b/i;
    for (const f of [...files, "index.html", "public/manifest.webmanifest"]) {
      const text = readText(f).replace(/<!--[\s\S]*?-->/g, "");
      expect(others.test(text)).toBe(false);
    }
  });
});
