import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { siteSettings } from "./site.mjs";

const { repository, url: pages, netlify } = JSON.parse(readFileSync(new URL("../release.json", import.meta.url), "utf8"));
const target = process.argv[2];
const address = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const url = target === "netlify" ? netlify : target === "vercel"
  ? (process.env.SITE_URL || (address ? "https://" + address + "/" : netlify))
  : pages;
const base = new URL(url).pathname;
siteSettings(base, url, repository);
const env = { ...process.env, VITE_BASE_PATH: base, SITE_URL: url, PROJECT_REPOSITORY: repository };
function run(...args) {
  const r = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (!process.argv.includes("--verify-only")) run("node_modules/vite/bin/vite.js", "build");
run("scripts/verify-dist.mjs", "dist", "--release", "--base=" + base);
