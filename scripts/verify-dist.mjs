#!/usr/bin/env node
/**
 * Post-build verification of dist/ for a static, no-network, subpath-safe deployment.
 *
 *   npm run build            # project page: VITE_BASE_PATH=/my-repo/ npm run build
 *   npm run verify:dist      # exits non-zero when an error is found
 *
 * What it can and cannot tell you:
 *  - It reads files. It does not run the application, so it cannot prove there is no network
 *    request at runtime. Run the Playwright network-contract spec for that.
 *  - Remote URLs found inside bundled third-party code are classified as "known inert" only when
 *    they match the allow-list below (documentation links in error messages and XML namespaces).
 *    Anything else is reported as an error so a person looks at it.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TEXT_EXT = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".txt", ".xml", ".svg"]);

/** URLs that appear as inert text in bundled code or markup and are never requested. */
export const KNOWN_INERT = [
  /^https?:\/\/www\.w3\.org\//,
  /^https?:\/\/react\.dev\/errors/,
  /^https?:\/\/react\.dev\/link\//,
  /^https?:\/\/reactjs\.org\//,
  /^https?:\/\/github\.com\/facebook\/react/,
  /^https?:\/\/github\.com\/Stuk\/jszip/,
  /^https?:\/\/stuk\.github\.io\/jszip/,
  /^https?:\/\/json-schema\.org\//,
  /^https?:\/\/fontawesome\.com(?:\/|$)/, // licence banner text inside the bundled Font Awesome Free packages; never requested
  /^https?:\/\/www\.sitemaps\.org\//,
  /^https?:\/\/schema\.org\//,
  /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/,
];

const SECRET_PATTERNS = [
  [/AKIA[0-9A-Z]{16}/, "AWS access key id"],
  [/gh[pousr]_[A-Za-z0-9]{36,}/, "GitHub token"],
  [/sk-[A-Za-z0-9]{32,}/, "API secret key"],
  [/-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/, "private key"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
];

const PLACEHOLDERS = /REPLACE-WITH-[A-Z-]+|YOUR-PRODUCTION-DOMAIN|<your-(?:user|repository)[^>]*>/i;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out.sort();
}

/**
 * @param {string} dist absolute or relative path to the build output
 * @param {{ expectBase?: string }} [options] expectBase: the base the build used, for example "/repo/"
 */
export function scanDist(dist, options = {}) {
  const errors = [];
  const warnings = [];
  const info = [];
  if (!fs.existsSync(path.join(dist, "index.html"))) {
    return { errors: [`${dist}/index.html does not exist. Run the build first.`], warnings, info, files: 0, totalBytes: 0, largest: [] };
  }
  const files = walk(dist);
  let totalBytes = 0;
  const sizes = [];

  for (const file of files) {
    const rel = path.relative(dist, file).split(path.sep).join("/");
    const bytes = fs.statSync(file).size;
    totalBytes += bytes;
    sizes.push({ file: rel, bytes });
    const ext = path.extname(file).toLowerCase();

    if (ext === ".map") errors.push(`${rel}: source map shipped. It exposes source paths and code; remove it from the deployment.`);
    if (!TEXT_EXT.has(ext)) continue;
    const text = fs.readFileSync(file, "utf8");

    const urls = new Set(text.match(/https?:\/\/[^\s"'`<>)\\]+/g) ?? []);
    for (const url of urls) {
      if (KNOWN_INERT.some((re) => re.test(url))) continue;
      if (/REPLACE-WITH|YOUR-PRODUCTION-DOMAIN/.test(url)) continue; // reported below as a placeholder
      errors.push(`${rel}: remote URL not on the inert allow-list: ${url.slice(0, 120)}`);
    }

    if (PLACEHOLDERS.test(text)) warnings.push(`${rel}: unreplaced deployment placeholder (${text.match(PLACEHOLDERS)[0]}). Update it before publishing.`);

    for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) errors.push(`${rel}: looks like a ${label}.`);

    if (/[A-Za-z]:\\Users\\|\/home\/[a-z0-9_-]+\/|\/Users\/[A-Za-z0-9_-]+\//.test(text)) warnings.push(`${rel}: contains a local file-system path from the build machine.`);

    if (ext === ".js" || ext === ".mjs" || ext === ".html") {
      for (const call of ["XMLHttpRequest", "sendBeacon", "new WebSocket", "EventSource(", "serviceWorker.register"]) {
        if (text.includes(call)) warnings.push(`${rel}: contains "${call}". Confirm it belongs to dead library code and is never reached.`);
      }
    }
  }

  const index = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const rootAbsolute = [...index.matchAll(/\s(?:src|href)=["'](\/[^/"'][^"']*)["']/g)].map((m) => m[1]);
  const base = options.expectBase;
  if (base && base !== "/") {
    for (const ref of rootAbsolute) if (!ref.startsWith(base)) errors.push(`index.html: "${ref}" is root-absolute but the site is served from ${base}. It will 404 on GitHub Pages.`);
  } else if (rootAbsolute.length > 0 && !base) {
    warnings.push(`index.html: root-absolute reference(s) ${rootAbsolute.slice(0, 3).join(", ")}. They only work when the site is served from the domain root. Pass the base you built with: --base=/<repository>/`);
  }
  const externalRefs = [...index.matchAll(/\s(?:src|href)=["'](?:https?:)?\/\/[^"']+["']/g)].map((m) => m[0].trim());
  for (const ref of externalRefs) errors.push(`index.html: loads another origin: ${ref}`);
  if (!/<html[^>]*\slang=/.test(index)) errors.push("index.html: <html> has no lang attribute.");
  if (!/name="viewport"/.test(index)) errors.push("index.html: no viewport meta tag.");

  // Check declared files, ignoring the inlined JavaScript and data-encoded assets.
  const servedAt = new URL(base ?? "/", "https://local.invalid");
  const paths = new Set(sizes.map(({ file }) => file));
  function checkAsset(owner, ref) {
    if (/^(?:data:|#|https?:|\/\/)/i.test(ref)) return;
    let resource;
    try {
      const url = new URL(ref, servedAt);
      if (url.origin !== servedAt.origin || !url.pathname.startsWith(servedAt.pathname)) {
        errors.push(`${owner}: asset outside the configured base: ${ref}`);
        return;
      }
      resource = decodeURIComponent(url.pathname.slice(servedAt.pathname.length));
    } catch {
      errors.push(`${owner}: invalid asset reference ${ref}`);
      return;
    }
    if (!paths.has(resource)) errors.push(`${owner}: missing local asset ${ref}`);
  }
  const markup = index.replace(/<!--[\s\S]*?-->/g, "").replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1");
  for (const [tag] of markup.matchAll(/<(?:img|link|script|source|meta)\b[^>]*>/gi)) {
    if (/^<meta/i.test(tag) && !/(?:og:image|twitter:image)["']/i.test(tag)) continue;
    const ref = tag.match(/\s(?:src|href|content)=["']([^"']+)["']/i)?.[1];
    if (ref) checkAsset("index.html", ref);
  }
  const manifestPath = path.join(dist, "manifest.webmanifest");
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const key of ["start_url", "scope"]) if (typeof manifest[key] === "string" && manifest[key].startsWith("/")) errors.push(`manifest.webmanifest: ${key} "${manifest[key]}" is root-absolute and breaks under a subpath.`);
    for (const icon of manifest.icons ?? []) {
      if (String(icon.src).startsWith("/")) errors.push(`manifest.webmanifest: icon "${icon.src}" is root-absolute and breaks under a subpath.`);
      else checkAsset("manifest.webmanifest", icon.src);
    }
  } else warnings.push("manifest.webmanifest is not in dist.");

  if (!fs.existsSync(path.join(dist, "404.html"))) warnings.push("404.html is not in dist. GitHub Pages will show its own 404 page.");
  else info.push("404.html present.");

  sizes.sort((a, b) => b.bytes - a.bytes);
  info.push(`${files.length} file(s), ${totalBytes} bytes total.`);
  return { errors, warnings, info, files: files.length, totalBytes, largest: sizes.slice(0, 5) };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const args = process.argv.slice(2);
  const dist = args.find((a) => !a.startsWith("--")) ?? "dist";
  const baseArg = args.find((a) => a.startsWith("--base="))?.slice(7);
  const result = scanDist(dist, { expectBase: baseArg });
  if (args.includes("--release")) {
    result.errors.push(...result.warnings.filter((line) => line.includes("unreplaced deployment placeholder")));
  }
  for (const line of result.info) console.log(`info    ${line}`);
  for (const [i, f] of result.largest.entries()) console.log(`info    largest ${i + 1}: ${f.file} ${f.bytes} bytes`);
  for (const line of result.warnings) console.log(`warning ${line}`);
  for (const line of result.errors) console.log(`error   ${line}`);
  console.log(`\n${result.errors.length} error(s), ${result.warnings.length} warning(s).`);
  process.exit(result.errors.length > 0 ? 1 : 0);
}
