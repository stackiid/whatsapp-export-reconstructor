/**
 * Optimizes the marketing/interface assets in public/.
 *
 * Only project-owned static assets are touched. Imported user media is never
 * recompressed, resized or altered anywhere in this project.
 *
 * Usage: node scripts/optimize-assets.mjs
 * Requires the optional dev dependency `sharp`.
 */

import { statSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";

const TARGETS = [
  { file: "public/social-preview.png", width: 1200, height: 630 },
];

async function main() {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    console.error("sharp is not installed. Run: npm i -D sharp");
    process.exitCode = 1;
    return;
  }

  for (const target of TARGETS) {
    if (!existsSync(target.file)) {
      console.warn(`skipped (missing): ${target.file}`);
      continue;
    }
    const before = statSync(target.file).size;
    const tmp = join(target.file, ".tmp.png");
    await sharp(target.file)
      .resize(target.width, target.height, { fit: "cover" })
      .png({ compressionLevel: 9, palette: true, quality: 80 })
      .toFile(tmp);
    renameSync(tmp, target.file);
    const after = statSync(target.file).size;
    console.log(`${target.file}: ${(before / 1024).toFixed(1)} KB -> ${(after / 1024).toFixed(1)} KB (${target.width}x${target.height})`);
  }
}

await main();
