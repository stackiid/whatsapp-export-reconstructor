// Run after npm run build. Synthetic fixtures only. Times start inside the browser.
import { chromium, devices } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

const server = await preview({ preview: { host: "127.0.0.1", port: 4219, strictPort: true, open: false } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--enable-precise-memory-info"],
});
const report = {
  browser: browser.version(),
  node: process.version,
  platform: process.platform,
  profile: "Pixel 7 emulation, 360 x 640, no CPU throttle, synthetic single TXT",
  timing:
    "Milliseconds from input event. DOM commit and next animation frame are proxies, not hardware presentation times.",
  httpAfterLoad: 0,
  opens: [],
};
const summarize = (values) => ({
  samples: values.length,
  p95ms: values.slice().sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1],
  ms: values,
});
const file = (count) => ({
  name: "Notes _chat.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(
    Array.from({ length: count }, (_, i) => `[21/06/2025, 12:05:00] Sam: Record ${i + 1}`).join("\n"),
  ),
});
async function fresh() {
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 360, height: 640 },
    locale: "en-GB",
  });
  const page = await context.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) report.httpAfterLoad++;
  });
  await page.evaluate(() => {
    window.measurements = [];
    const current = () => window.measurements.at(-1);
    const start = () => window.measurements.push({ start: performance.now() });
    document.addEventListener(
      "change",
      (e) => {
        if (e.target.dataset.testid === "file-input") start();
      },
      true,
    );
    document.addEventListener(
      "click",
      (e) => {
        const label = e.target.closest("button")?.innerText.trim();
        if (label === "Try again") start();
        if (label === "Cancel") current().cancel = performance.now();
      },
      true,
    );
    const after = (time) => +(performance.now() - time).toFixed(1);
    new MutationObserver(() => {
      const sample = current();
      if (!sample) return;
      const heading = document.querySelector("h1")?.textContent;
      if (heading === "Opening file" && !sample.started) {
        sample.started = true;
        sample.stageDOM = after(sample.start);
        requestAnimationFrame(() => {
          sample.stageFrame = after(sample.start);
        });
      }
      if (!sample.readerFrame && document.querySelector("[data-reader]") && !sample.reader) {
        sample.reader = true;
        requestAnimationFrame(() => {
          sample.readerFrame = after(sample.start);
        });
      }
      if (sample.cancel) {
        const stopped = document.querySelector("h2")?.textContent === "Import cancelled";
        if (!sample.feedback && (stopped || document.querySelector("header button:disabled"))) {
          sample.feedback = true;
          sample.cancelDOM = after(sample.cancel);
          requestAnimationFrame(() => {
            sample.cancelFrame = after(sample.cancel);
          });
        }
        if (stopped && sample.stoppedDOM === undefined) sample.stoppedDOM = after(sample.cancel);
      }
    }).observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true });
  });
  return page;
}
try {
  for (const count of [1000, 10000, 100000]) {
    const page = await fresh();
    const button = await page.getByRole("button", { name: "Import WhatsApp Chat" }).boundingBox();
    assert(button && button.y + button.height <= 640);
    const cdp = await page.context().newCDPSession(page);
    const heap = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return page.evaluate(() => +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1));
    };
    const before = await heap();
    await page.getByTestId("file-input").setInputFiles(file(count));
    await page.waitForFunction(() => window.measurements[0]?.readerFrame, undefined, { timeout: 90000 });
    const timing = await page.evaluate(() => window.measurements[0]);
    assert.equal(await page.locator("[data-reader]").getAttribute("data-total"), String(count));
    assert.equal(await page.locator('[data-record="' + count + '"]').count(),1);
    const open = await heap();
    const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
    await click("Settings");
    await click("Clear all data");
    await click("Clear everything");
    await page.locator("#welcome").waitFor();
    assert.equal(await page.locator("[data-reader]").count(), 0);
    const cleared = await heap();
    report.opens.push({
      count,
      buttonBottom: Math.ceil(button.y + button.height),
      stageDOMms: timing.stageDOM,
      stageFrameMs: timing.stageFrame,
      readerFrameMs: timing.readerFrame,
      heapMiB: { before, open, cleared },
    });
    console.log(report.opens.at(-1));
    await page.context().close();
  }
  const page = await fresh();
  for (let i = 0; i < 20; i++) {
    if (i) await page.getByRole("button", { name: "Try again" }).click();
    else await page.getByTestId("file-input").setInputFiles(file(35000));
    await page.locator("p[role=status]").filter({ hasText: "Parsing messages" }).waitFor({ state: "attached" });
    // Check that Cancel remains in view after scrolling, without Playwright auto-scroll.
    await page
      .locator("main")
      .first()
      .evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    const box = await cancel.boundingBox();
    assert(box && box.y >= 0 && box.y + box.height <= 640 && box.height >= 44);
    await cancel.click();
    await page.waitForFunction(() => {
      const s = window.measurements.at(-1);
      return s?.cancelFrame !== undefined && s.stoppedDOM !== undefined;
    });
    assert.equal(await page.locator("[data-reader]").count(), 0);
  }
  const samples = await page.evaluate(() => window.measurements);
  assert.equal(samples.length, 20);
  report.repeated = { records: 35000, operation: "one selection and 19 retries, each cancelled during parsing" };
  for (const key of ["stageDOM", "stageFrame", "cancelDOM", "cancelFrame", "stoppedDOM"]) {
    const values = samples.map((s) => s[key]);
    assert(values.every(Number.isFinite));
    report.repeated[key] = summarize(values);
  }
  assert.equal(report.httpAfterLoad, 0);
  await writeFile(process.env.BENCH_OUT ?? "phase-07-browser.json", JSON.stringify(report, null, 2) + "\n");
  console.log(
    "20 cancels. P95 request to next frame",
    report.repeated.cancelFrame.p95ms,
    "ms. P95 stopped",
    report.repeated.stoppedDOM.p95ms,
    "ms.",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
