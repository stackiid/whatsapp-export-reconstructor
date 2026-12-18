// Run after npm run build. Uses only synthetic files. Optional second path retains the rendered samples for inspection.
import { chromium, devices } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import sharp from "sharp";
const server = await preview({ preview: { host: "127.0.0.1", port: 4219, strictPort: true, open: false } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--enable-precise-memory-info"],
});
const result = {
  browser: browser.version(),
  node: process.version,
  platform: process.platform,
  profile: "Pixel 7 emulation, no CPU throttle. Network disabled after page load.",
  timing:
    "Generate click to reading downloaded bytes, including the initial 180 ms cancellation window. Heap snapshots exclude native image buffers.",
  runs: [],
  requests: 0,
};
const stats = (ms) => ({
  samples: ms.length,
  p95ms: ms.length >= 20 ? ms.slice().sort((a, b) => a - b)[Math.ceil(ms.length * 0.95) - 1] : null,
  ms,
});
const save = async (name, data) => {
  if (process.argv[3]) await writeFile(join(process.argv[3], name), data);
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
const errors = [];
async function open(input) {
  const c = await browser.newContext({ ...devices["Pixel 7"], locale: "en-GB" });
  const p = await c.newPage();
  p.setDefaultTimeout(90000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls.local[0], { waitUntil: "networkidle" });
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) result.requests++;
  });
  await c.setOffline(true);
  await p.getByTestId("file-input").setInputFiles(input);
  await button(p, "Export conversation").click();
  return p;
}
const sample = (count) => ({
  name: "Weekend plans _chat.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(
    Array.from({ length: count }, (_, i) => "13/05/2024, 10:15 - Noor: Route card " + (i + 1)).join("\n"),
  ),
});
const pick = (p, name) => p.getByRole("button", { name: new RegExp("^" + name) }).click();
async function download(p, format) {
  const action = button(p, "Generate " + format);
  await action.waitFor();
  const event = p.waitForEvent("download", { timeout: 120000 });
  const t = performance.now();
  await action.evaluate((el) => el.click());
  const d = await event;
  const data = await readFile(await d.path());
  const ms = Math.round(performance.now() - t);
  await d.delete();
  return { data, ms };
}
const heap = (p) => p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 2 ** 20));
async function cancel(p) {
  await pick(p, "HTML");
  const downloads = [];
  p.on("download", (d) => downloads.push(d.suggestedFilename()));
  const times = await p.evaluate(async () => {
    const find = (label) => [...document.querySelectorAll("button")].find((el) => el.textContent.trim() === label);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const until = async (predicate) => {
      const t = performance.now();
      while (!predicate()) {
        if (performance.now() - t > 5000) throw Error("Timed out awaiting export state");
        await frame();
      }
    };
    const feedback = [],
      stopped = [];
    for (let i = 0; i < 20; i++) {
      const t = performance.now();
      find("Generate HTML").click();
      await until(() => find("Cancel"));
      feedback.push(Math.round(performance.now() - t));
      await until(() => document.body.innerText.includes("Writing HTML"));
      const start = performance.now();
      find("Cancel").click();
      await until(() => document.body.innerText.includes("Export cancelled.") && !find("Cancel"));
      stopped.push(Math.round(performance.now() - start));
    }
    return { feedback, stopped };
  });
  assert.deepEqual(downloads, []);
  return {
    feedbackToCancelAvailable: stats(times.feedback),
    cancelDuringHTMLToStopped: stats(times.stopped),
    downloads: downloads.length,
  };
}
try {
  if (process.argv[3]) await mkdir(process.argv[3], { recursive: true });
  for (const count of [1000, 10000, 100000]) {
    const p = await open(sample(count));
    const run = { count, heapBeforeMiB: await heap(p) };
    if (count === 10000) run.cancellation = await cancel(p);
    await pick(p, "TXT");
    const durations = [];
    for (let i = 0; i < (count === 1000 ? 20 : 1); i++) {
      const { data, ms } = await download(p, "TXT");
      durations.push(ms);
      const rows = data
        .toString()
        .split("\n")
        .filter((r) => r.startsWith("["));
      assert.equal(rows.length, count);
      assert(rows.every((r, i) => r === "[13/05/2024, 10:15] Noor: Route card " + (i + 1)));
      run.bytes = data.length;
    }
    run.txt = stats(durations);
    run.heapAfterMiB = await heap(p);
    result.runs.push(run);
    console.log(run);
    await p.context().close();
  }
  for (const [format, count] of [
    ["PNG", 60],
    ["PDF", 1000],
  ]) {
    const p = await open(sample(count));
    await pick(p, format);
    await p.locator("#scale").press("Home");
    assert.equal(await p.locator("#scale").inputValue(), "1");
    const { data, ms } = await download(p, format === "PDF" ? "PDF · Image PDF" : format);
    const run = { format, count, scale: 1, bytes: data.length, ms, heapAfterMiB: await heap(p) };
    if (format === "PNG") {
      const zip = await JSZip.loadAsync(data, { checkCRC32: true });
      const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
      run.pages = manifest.files.length;
      assert.equal(manifest.records, count);
      for (const f of manifest.files) {
        const bytes = await zip.file(f.path).async("nodebuffer");
        assert.equal(createHash("sha256").update(bytes).digest("hex"), f.sha256);
        const meta = await sharp(bytes).metadata();
        assert.equal(meta.format, "png");
        assert(meta.width > 0 && meta.height > 0);
        await save(f.path, bytes);
      }
    } else {
      assert.equal(data.subarray(0, 5).toString(), "%PDF-");
      run.pages = (data.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
      assert(run.pages > 1);
      await save("image.pdf", data);
    }
    console.log(run);
    result.runs.push(run);
    await p.context().close();
  }
  const z = new JSZip();
  const sizes = [-1, 0, 1, 2].map((offset) => 12 * 1024 ** 2 + offset);
  z.file(
    "Pictures _chat.txt",
    sizes.map((_, i) => "13/05/2024, 09:19 - Noor: sample" + i + ".pdf (file attached)").join("\n"),
  );
  for (const [i, size] of sizes.entries()) {
    const bytes = Buffer.alloc(size);
    bytes.write("%PDF-1.4\n");
    z.file("sample" + i + ".pdf", bytes);
  }
  const p = await open({
    name: "Pictures.zip",
    mimeType: "application/zip",
    buffer: await z.generateAsync({ type: "nodebuffer", compression: "STORE" }),
  });
  await pick(p, "HTML");
  await button(p, "Review omissions (2)").click();
  const review = await p.locator("[data-export-review]").innerText();
  for (const name of ["sample2.pdf", "sample3.pdf"]) assert(review.includes(name));
  const { data, ms } = await download(p, "HTML");
  const html = data.toString();
  assert(html.includes("Media embedded: 2. Skipped: 2."));
  const list = html.split("Files left out of this HTML</h2>")[1];
  assert(list.includes("sample2.pdf") && list.includes("sample3.pdf") && !list.includes("sample1.pdf"));
  const embedded = [...html.matchAll(/base64,([a-zA-Z0-9+/=]+)/g)].map((m) => Buffer.from(m[1], "base64").length);
  assert.deepEqual(embedded, sizes.slice(0, 2));
  result.htmlBoundary = { sizes, embedded, omitted: 2, bytes: data.length, ms };
  await p.context().close();
  assert.equal(result.requests, 0);
  assert.deepEqual(errors, []);
  console.log(result.htmlBoundary, "Unexpected HTTP requests", result.requests);
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + "\n");
} finally {
  await browser.close();
  await server.close();
}
