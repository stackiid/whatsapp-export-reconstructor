import { sourceBundle } from "./scripts/sourceBundle";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1];
const base = process.env.VITE_BASE_PATH ?? (process.env.GITHUB_ACTIONS && repositoryName ? `/${repositoryName}/` : "/");

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), viteSingleFile({ overrideConfig: { base } }), sourceBundle(__dirname)],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
