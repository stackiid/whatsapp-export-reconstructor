/**
 * Opt-in performance measurements. Skipped unless called with npm run test:bench or RUN_BENCH=1, so normal test runs stay fast and
 * timing noise never fails a build. Results are printed and, when BENCH_OUT is set, written as JSON.
 *
 *   BENCH_OUT=bench-results.json npm run test:bench
 *
 * These are Node (V8) timings on whatever machine runs them. They are not browser measurements.
 */
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { fakeJpeg } from "../fixtures/samples";
import { fs, path, root } from "../helpers/node";
import { buildChatDocument, parseConversation } from "@/core/parser";
import { buildIndex, EMPTY_FILTERS, countMatches } from "@/core/search";
import { computeAnalytics } from "@/core/analytics";
import { toCsv } from "@/core/export/csv";
import { toHtml, toJson, toTxt } from "@/core/export/serialize";
import { DEFAULT_EXPORT_OPTIONS } from "@/core/export/options";
import { EMPTY_RULES, redactDocument } from "@/core/redaction";
import { runImport } from "@/core/pipeline";
import { sha256OfBlob } from "@/core/integrity";
import { registry } from "@/core/resources";
import { buildDocumentationBundle } from "@/core/evidence";
import type { ChatDocument } from "@/core/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
const proc: any = (globalThis as any).process;
const enabled = proc.env.RUN_BENCH === "1" || proc.env.npm_lifecycle_event === "test:bench";
const run = enabled ? it : it.skip;

const names = ["Alice Nakamura", "Bob Stone", "Carol O'Doherty", "Dana Reyes", "Eli Park", "Fatima Khan"];
const words = "the meeting tomorrow photo dinner call later thanks please send address project invoice weekend flight ok great see you".split(" ");

function chatText(count: number): string {
  const lines: string[] = [];
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < count; i += 1) {
    const day = 1 + Math.floor(i / 400) % 28;
    const month = 1 + Math.floor(i / 11200) % 12;
    const hh = String(Math.floor(rnd() * 24)).padStart(2, "0");
    const mm = String(Math.floor(rnd() * 60)).padStart(2, "0");
    const who = names[Math.floor(rnd() * names.length)];
    let body = Array.from({ length: 3 + Math.floor(rnd() * 12) }, () => words[Math.floor(rnd() * words.length)]).join(" ");
    if (i % 997 === 0) body += " call +44 7700 900123 or bob@example.com";
    if (i % 250 === 0) body = `IMG-20240512-WA${String(i % 9999).padStart(4, "0")}.jpg (file attached)`;
    lines.push(`[${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/2024, ${hh}:${mm}:${String(i % 60).padStart(2, "0")}] ${who}: ${body}`);
  }
  return lines.join("\n");
}

const results: Record<string, unknown>[] = [];
const mb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;

async function measure<T>(name: string, size: string, fn: () => T | Promise<T>): Promise<T> {
  (globalThis as any).gc?.();
  const before = proc.memoryUsage();
  const t0 = performance.now();
  const value = await fn();
  const ms = Math.round(performance.now() - t0);
  const after = proc.memoryUsage();
  const row = { scenario: name, size, ms, heapDeltaMB: mb(after.heapUsed - before.heapUsed), rssMB: mb(after.rss) };
  results.push(row);
  console.log(`${name.padEnd(34)} ${size.padEnd(18)} ${String(ms).padStart(7)} ms   heap Δ ${String(row.heapDeltaMB).padStart(7)} MB   rss ${row.rssMB} MB`);
  return value;
}

const asDoc = (text: string): ChatDocument => {
  const parsed = parseConversation(text, { sourcePath: "b _chat.txt", sourceFileName: "b _chat.txt", mediaPresent: true, encoding: "utf-8", platform: "auto", dateOrder: "auto" });
  return buildChatDocument(parsed, {
    sourceFileName: "b _chat.txt", sourcePath: "b _chat.txt", sourceFilePath: "b _chat.txt", parseDurationMs: 0, skippedLines: 0, unreferencedMediaCount: 0,
    attachmentsMatched: 0, attachmentsMissing: 0, attachmentsAmbiguous: 0, attachmentsUnsupported: 0,
  } as Parameters<typeof buildChatDocument>[1]) as ChatDocument;
};

describe("performance benchmarks (opt-in)", () => {
  run("parse and normalize at increasing sizes", async () => {
    for (const n of [1_000, 10_000, 100_000, 250_000]) {
      const text = chatText(n);
      const doc = await measure("parse + normalize", `${n.toLocaleString()} records (${mb(text.length)} MB)`, () => asDoc(text));
      expect(doc.messages.length).toBe(n);
    }
  });

  run("search, analytics, exports and redaction on 100,000 records", async () => {
    const doc = asDoc(chatText(100_000));
    const index = await measure("build search index", "100,000 records", () => buildIndex(doc.messages));
    // Exercise the same uncapped, cancellable counter as the search screen.
    for (const [label, query] of [["rare term", "invoice flight"], ["very common term", "the"], ["phrase", '"see you"']] as const) {
      const counted = await measure(`count all: ${label}`, "100,000 records", () =>
        countMatches([doc], { [doc.id]: index }, { ...EMPTY_FILTERS, query }, new AbortController().signal, () => {}),
      );
      expect(counted?.scanned).toBe(doc.messages.length);
      if (query === "the") expect(counted?.hits.length).toBeGreaterThan(400);
    }
    // Separate UI feedback (browser script) from actual promise settlement.
    const stopMs: number[] = [];
    for (let i = 0; i < 20; i++) {
      const task = new AbortController();
      let start = 0;
      const matchSet = await countMatches([doc], { [doc.id]: index }, EMPTY_FILTERS, task.signal, () => {
        start = performance.now();
        task.abort();
      });
      const elapsed = performance.now() - start;
      expect(matchSet).toBeNull();
      stopMs.push(Math.round(elapsed * 100) / 100);
    }
    results.push({
      scenario: "cancel at first progress until count settles",
      size: "100,000 records",
      samples: stopMs.length,
      p95ms: [...stopMs].sort((a, b) => a - b)[18],
      stopMs,
    });
    await measure("analytics", "100,000 records", () => computeAnalytics([doc]));
    const txt = await measure("export TXT", "100,000 records", () => toTxt(doc, doc.messages));
    const json = await measure("export JSON", "100,000 records", () => toJson(doc, doc.messages));
    const csv = await measure("export CSV", "100,000 records", () => toCsv(doc, doc.messages));
    console.log(`   output sizes: TXT ${mb(txt.length)} MB, JSON ${mb(json.length)} MB, CSV ${mb(csv.length)} MB`);
    await measure("export HTML (no media)", "10,000 records", () => toHtml(doc, doc.messages.slice(0, 10_000), { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false }));
    const alice = doc.participants.find((p) => p.displayName === "Alice Nakamura")!.id;
    await measure("redact names+phones+emails", "100,000 records", () => redactDocument(doc, { ...EMPTY_RULES, participantIds: [alice], phoneNumbers: true, emailAddresses: true }));
    await measure("documentation bundle (no media)", "10,000 records", () =>
      buildDocumentationBundle({
        doc, messages: doc.messages.slice(0, 10_000), options: { ...DEFAULT_EXPORT_OPTIONS, includeMedia: false },
        provenance: { archiveName: "b.zip", sourceFilePath: "b _chat.txt", parser: { id: "whatsapp", version: "1.0.0" }, importDiagnostics: [] }, entriesById: new Map(),
      }),
    );
  });

  run("archive import: many files, nesting, large text, hashing", async () => {
    const asFile = (bytes: Uint8Array, name: string) => new File([new Blob([bytes as unknown as BlobPart])], name, { type: "application/zip" });

    const many = new JSZip();
    many.file("Trip _chat.txt", chatText(5_000));
    for (let i = 0; i < 2_000; i += 1) many.file(`IMG-20240512-WA${String(i).padStart(4, "0")}.jpg`, fakeJpeg(256));
    const manyBytes = await many.generateAsync({ type: "uint8array" });
    const media = await measure("import: 2,000 media entries", `${mb(manyBytes.length)} MB zip`, () => runImport({ file: asFile(manyBytes, "many.zip"), onStage: () => {} }));
    expect(media.conversations).toHaveLength(1);
    expect(media.conversations[0].messages).toHaveLength(5_000);
    expect(media.inventory.mediaEntries).toHaveLength(2_000);
    expect(media.conversations[0].importSummary).toMatchObject({
      attachmentsMatched: 8, attachmentsMissing: 12, attachmentsAmbiguous: 0, unreferencedMediaCount: 1_992,
    });
    registry.revokeAll();

    const inner = new JSZip();
    inner.file("Inner _chat.txt", chatText(2_000));
    const innerBytes = await inner.generateAsync({ type: "uint8array" });
    const outer = new JSZip();
    outer.file("nested.zip", innerBytes);
    outer.file("readme.txt", "x");
    const outerBytes = await outer.generateAsync({ type: "uint8array" });
    const nested = await measure("import: nested ZIP", "2 levels", () => runImport({ file: asFile(outerBytes, "nested.zip"), onStage: () => {} }));
    expect(nested.conversations).toHaveLength(1);
    expect(nested.conversations[0].messages).toHaveLength(2_000);
    registry.revokeAll();

    const big = new JSZip();
    big.file("Big _chat.txt", chatText(250_000));
    const bigBytes = await big.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    const imported = await measure("import: 250,000-record text", `${mb(bigBytes.length)} MB zip`, () => runImport({ file: asFile(bigBytes, "big.zip"), onStage: () => {} }));
    expect(imported.conversations[0].messages.length).toBe(250_000);
    registry.revokeAll();

    const blob = new Blob([new Uint8Array(64 * 1024 * 1024)]);
    await measure("SHA-256", "64 MB", () => sha256OfBlob(blob));
  });

  run("writes results when requested", () => {
    const out = proc.env.BENCH_OUT as string | undefined;
    if (!out) return;
    const os: any = proc.getBuiltinModule("node:os");
    const payload = {
      generatedAt: new Date().toISOString(),
      environment: { node: proc.version, platform: `${proc.platform}/${proc.arch}`, cpu: os.cpus()[0]?.model, cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30), note: "Node (V8) timings, not browser measurements." },
      results,
    };
    fs.writeFileSync(path.join(root, out), `${JSON.stringify(payload, null, 2)}\n`);
  });
});
