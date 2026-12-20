import JSZip from "jszip";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import files from "./source-files.json";

// Fixed project inputs only. Never glob the host's working tree or browser files.
export function sourceBundle(root: string): Plugin {
  const name = "app-source.zip";
  const makeZip = () => {
    const zip = new JSZip();
    for (const file of files) {
      const path = resolve(root, file);
      if (
        !/^[a-zA-Z0-9._/-]+$/.test(file) ||
        file.split("/").some((s) => ["", ".", ".."].includes(s)) ||
        !lstatSync(path).isFile() ||
        realpathSync(path) !== path
      ) {
        throw new Error(`Invalid project source entry: ${file}`);
      }
      zip.file(file, readFileSync(path), { date: new Date(Date.UTC(2000, 0, 1)), createFolders: false });
    }
    return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  };
  return {
    name: "download-project-source",
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: name, source: await makeZip() });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== server.config.base + name || req.method !== "GET") return next();
        try {
          const body = await makeZip();
          res.setHeader("Content-Type", "application/zip");
          res.setHeader("Content-Disposition", 'attachment; filename="app-source.zip"');
          res.end(body);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
