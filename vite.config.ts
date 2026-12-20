import { siteSettings, writeSite } from "./scripts/site.mjs";
import { sourceBundle } from "./scripts/sourceBundle";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const base = process.env.VITE_BASE_PATH ?? "/";
const site = siteSettings(base, process.env.SITE_URL, process.env.PROJECT_REPOSITORY);

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile({ overrideConfig: { base } }),
    sourceBundle(__dirname),
    {
      name: "pages-metadata",
      apply: "build",
      enforce: "post",
      writeBundle(options) {
        if (!options.dir) throw Error("Missing output directory.");
        writeSite(options.dir, site);
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
