// Original Chat Reconstructor artwork. Rasterize at build preparation time for offline use.
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const artwork = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="528" height="528" viewBox="0 0 44 44" fill="none" stroke-width="2.4" stroke-linejoin="round">' +
    '<path fill="#07594b" stroke="#07594b" d="M14 23q0-9 9-9h8q10 0 10 10v2q0 7-5 9v6l-8-5h-5q-9 0-9-9Z"/>' +
    '<path fill="#25d366" stroke="#104438" d="M3 14Q3 4 13 4h10q10 0 10 10v3q0 10-10 10h-8l-8 6v-8Q3 22 3 17Z"/>' +
    '<path d="M11 13h14m-14 6h9" stroke="#104438" stroke-linecap="round"/></svg>',
);
const raster = (size) => sharp(artwork).resize(size).png({ palette: true, dither: 0 });
await raster(192).toFile("public/icon.png");
await raster(96).toFile("src/brand.png");
const favicon = "data:image/png;base64," + (await raster(48).toBuffer()).toString("base64");
for (const file of ["index.html", "public/404.html"]) {
  const html = readFileSync(file, "utf8");
  writeFileSync(file, html.replace(/data:image\/png;base64,[\w+/=]+/g, favicon));
}
