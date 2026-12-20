// Render the public share card from the reader's own vector artwork and installed font.
// Run after npm run build and rebuild to include the resulting PNG and vector source.
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  const illustration = await page
    .locator(".archive-art")
    .first()
    .evaluate((e) => {
      const art = e.cloneNode(true);
      art.setAttribute("x", "615");
      art.setAttribute("y", "69");
      art.setAttribute("width", "545");
      art.setAttribute("height", "490");
      return new XMLSerializer().serializeToString(art);
    });
  const font = await readFile("node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2");
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="WhatsApp Export Reconstructor">',
    "<style>@font-face{font-family:Figtree;src:url(data:font/woff2;base64," +
      font.toString("base64") +
      ') format("woff2");font-weight:300 900}text{font-family:Figtree,sans-serif;fill:#112d26}</style>',
    '<rect width="1200" height="630" fill="#fcf5eb"/>',
    '<rect x="71" y="70" width="46" height="46" rx="13" fill="#21cd68"/>',
    '<path stroke="#112d26" stroke-width="3.6" stroke-linecap="round" fill="none" d="M83 86h22M83 93h17M83 100h10"/>',
    '<text x="132" y="102" font-size="25" font-weight="650">Independent open-source reader</text>',
    '<g font-weight="690" font-size="80" letter-spacing="-3.7"><text x="67" y="238">WhatsApp</text><text x="67" y="319">Export</text><text x="67" y="400">Reconstructor</text></g>',
    '<g font-weight="460" font-size="32" letter-spacing="-0.5"><text x="71" y="492">Read and search your exported chats.</text><text x="71" y="536">Your files stay in your browser.</text></g>',
    illustration,
    "</svg>",
  ].join("\n");
  await writeFile("public/social-preview.svg", svg + "\n");
  await page.goto(pathToFileURL(resolve("public/social-preview.svg")).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "public/social-preview.png" });
} finally {
  await browser.close();
}
