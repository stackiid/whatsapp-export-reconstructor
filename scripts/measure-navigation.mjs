// Build first, then run this file from the project root. Synthetic data only.
import { chromium, devices } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const server = await preview({ preview: { host: "127.0.0.1", port: 4197, strictPort: true, open: false } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--enable-precise-memory-info"],
});
const report = {
  browser: browser.version(),
  node: process.version,
  platform: process.platform,
  profile: "Pixel 7 emulation, no CPU throttle",
  runs: [],
};
const stats = (values) => ({
  samples: values.length,
  p95ms: values.slice().sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1],
  ms: values,
});
try {
  for (const count of [1000, 10000, 100000]) {
    const context = await browser.newContext({ ...devices["Pixel 7"], locale: "en-GB" });
    const page = await context.newPage();
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForLoadState("networkidle");
    let requests = 0;
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests++;
    });
    await context.setOffline(true);
    const text = Array.from({ length: count }, (_, i) => "13/05/2024, 10:15 - Noor: Route card for stop " + (i + 1)).join("\n");
    await page.evaluate(() => {
      document.addEventListener(
        "change",
        () => {
          window.t0 = performance.now();
        },
        { once: true, capture: true },
      );
    });
    await page
      .getByTestId("file-input")
      .setInputFiles({ name: "Map _chat.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
    await page.locator("[data-reader]").waitFor({ timeout: 90000 });
    const cold = await page.evaluate(() => ({
      importMs: Math.round(performance.now() - window.t0),
      heapMiB: Math.round(performance.memory.usedJSHeapSize / 2 ** 20),
    }));
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    const bounds = await page.evaluate(async (n) => {
      const button = (name) => [...document.querySelectorAll("button")].find((el) => el.textContent.trim() === name);
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const times = [];
      let peak = 0;
      for (let i = 0; i < 20; i++) {
        const start = performance.now();
        if(i%2===0){button("Jump").click();await frame();}
        button(i % 2 === 0 ? "First message" : "Latest").click();
        await frame();
        await frame();
        const row = document.querySelector('[data-record="' + (i % 2 === 0 ? 1 : n) + '"]');
        if (!row) throw Error("Target is missing");
        const rect = row.getBoundingClientRect(),
          root = document.querySelector("[data-reader]").getBoundingClientRect();
        if (rect.bottom <= root.top || rect.top >= root.bottom) throw Error("Target outside the reader");
        peak = Math.max(peak, document.querySelectorAll("[data-record]").length);
        times.push(Math.round(performance.now() - start));
      }
      return { times, peak };
    }, count);
    assert(bounds.peak <= 96);
    await page.getByRole("button", { name: "Search this conversation" }).click();
    const queries = await page.evaluate(async (n) => {
      const input = document.querySelector('input[type="search"]');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const first = [],
        complete = [],
        cancel = [];
      function query(value) {
        set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      for (let i = 0; i < 20; i++) {
        const start = performance.now();
        query(i % 2 === 0 ? "route" : "card");
        let initial;
        do {
          await frame();
          if (!initial && document.querySelector("[data-hit]")) initial = performance.now();
          if (performance.now() - start > 5000) throw Error("Search stalled");
        } while (!document.querySelector("[data-hit]:enabled"));
        first.push(Math.round(initial - start));
        complete.push(Math.round(performance.now() - start));
        if (!document.querySelector("[data-results]").textContent.includes(n.toLocaleString() + " results"))
          throw Error("Wrong total");
      }
      if (n === 100000) {
        for (let i = 0; i < 20; i++) {
          await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
              observer.disconnect();
              reject(Error("No cancellation point"));
            }, 4000);
            const observer = new MutationObserver(() => {
              const cancelButton = [...document.querySelectorAll("button")].find((el) => el.textContent === "Cancel search");
              if (cancelButton && document.querySelector("[data-hit]:disabled")) {
                observer.disconnect();
                clearTimeout(timeout);
                const start = performance.now();
                cancelButton.click();
                requestAnimationFrame(() => {
                  if (!document.body.textContent.includes("Counting cancelled")) return reject(Error("Late result"));
                  cancel.push(Math.round(performance.now() - start));
                  resolve();
                });
              }
            });
            observer.observe(document.body, { childList: true, subtree: true });
            query(i % 2 === 0 ? "stop" : "route");
          });
        }
      }
      return { first, complete, cancel };
    }, count);
    assert.equal(requests, 0);
    const result = {
      count,
      ...cold,
      peakRows: bounds.peak,
      jumps: stats(bounds.times),
      firstPage: stats(queries.first),
      complete: stats(queries.complete),
      cancel: queries.cancel.length ? stats(queries.cancel) : undefined,
      requests,
    };
    console.log(count, cold, result.jumps.p95ms, result.firstPage.p95ms, result.complete.p95ms, result.cancel?.p95ms);
    report.runs.push(result);
    await context.close();
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
} finally {
  await browser.close();
  server.httpServer.close();
}
