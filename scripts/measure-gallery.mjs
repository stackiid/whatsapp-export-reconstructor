// Run against the local production build. No personal media or hosted assets.
import { chromium, devices } from "playwright";
import { preview } from "vite";
import JSZip from "jszip";
import sharp from "sharp";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const count = 2000;
const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: "teal" } })
  .png()
  .toBuffer();
const zip = new JSZip();
const lines = Array.from({ length: count }, (_, i) => {
  const name = "IMG-20260416-WA" + String(i).padStart(4, "0") + ".png";
  zip.file(name, png);
  return "16/04/2026, 10:00 - Noor: " + name + " (file attached)";
});
zip.file("Gallery _chat.txt", lines.join("\n"));
const buffer = await zip.generateAsync({ type: "nodebuffer" });
const server = await preview({ preview: { host: "127.0.0.1", port: 4196, strictPort: true, open: false } });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const page = await browser.newPage({ ...devices["Pixel 7"], locale: "en-GB" });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0], { waitUntil: "networkidle" });
  let requests = 0;
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests++;
  });
  await page.context().setOffline(true);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const begin = performance.now();
  await page.getByTestId("file-input").setInputFiles({ name: "Gallery.zip", mimeType: "application/zip", buffer });
  await page.getByRole("button", { name: "Open media gallery" }).waitFor();
  const ready = performance.now();
  await click("Open media gallery");
  await page.getByRole("button", { name: "Linked " + count, exact: true }).waitFor();
  const gallery = page.locator("[data-gallery-scroll]");
  const cards = gallery.getByRole("button", { name: /^Open IMG-/ });
  await cards
    .first()
    .locator("img")
    .evaluate((img) => img.decode());
  const decoded = performance.now();
  const initial = await cards.count();
  assert.equal(initial, 24);
  await click("Show more");
  const expanded = await cards.count();
  assert.equal(expanded, 48);
  await gallery.evaluate((el) => (el.scrollTop = 840));
  await page.waitForFunction(() => document.querySelector("[data-gallery-scroll]").scrollTop === 840);
  await click("Back to conversation");
  await click("Open media gallery");
  await cards.nth(47).waitFor({ state: "attached" });
  const restored = await gallery.evaluate((el) => el.scrollTop);
  assert.equal(restored, 840);
  await click("Back to conversation");
  await click("Settings");
  await click("Clear all data");
  await click("Clear everything");
  await page.locator("#welcome").waitFor();
  assert.equal(await page.locator("[data-reader], [data-gallery-scroll]").count(), 0);
  assert.deepEqual(errors, []);
  assert.equal(requests, 0);
  const report = {
    browser: browser.version(),
    node: process.version,
    platform: process.platform,
    profile:
      "Pixel 7 emulation, offline after load, one sample. Repeated 40 x 30 PNG with 2,000 unique filenames. Elapsed times include automation.",
    count,
    zipBytes: buffer.length,
    importMs: Math.round(ready - begin),
    galleryFirstDecodeMs: Math.round(decoded - ready),
    initial,
    expanded,
    restoredScrollPx: restored,
    cleared: true,
    requests,
    errors,
  };
  console.log(report);
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
} finally {
  await browser.close();
  server.httpServer.close();
}
