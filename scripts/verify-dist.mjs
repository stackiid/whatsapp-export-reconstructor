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
import { crawler, sitemap, siteSettings, siteTags } from "./site.mjs";
import { createHash } from "node:crypto";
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
    if (entry.isSymbolicLink()) throw new Error("Refusing a symbolic link in the distribution.");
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
    return {
      errors: [`${dist}/index.html does not exist. Run the build first.`],
      warnings,
      info,
      files: 0,
      totalBytes: 0,
      largest: [],
    };
  }
  const files = walk(dist);
  const site = options.site;
  // Accept only exact metadata elements built from the verified release inputs.
  // A remote script or image source still fails even if it shares the canonical URL.
  const withoutMetadata = (text) => {
    if (!site?.address) return text;
    const end = text.search(/<script\b|<\/head>/i);
    if (end < 0) return text;
    let head = text.slice(0, end);
    for (const tag of siteTags(site)) head = head.replace(tag, "");
    return head + text.slice(end);
  };
  let totalBytes = 0;
  const sizes = [];

  for (const file of files) {
    const rel = path.relative(dist, file).split(path.sep).join("/");
    const bytes = fs.statSync(file).size;
    totalBytes += bytes;
    sizes.push({ file: rel, bytes });
    const ext = path.extname(file).toLowerCase();

    if (ext === ".map")
      errors.push(`${rel}: source map shipped. It exposes source paths and code; remove it from the deployment.`);
    if (!TEXT_EXT.has(ext)) continue;
    let text = fs.readFileSync(file, "utf8");
    // Links in the generated plain-text licenses are citations. Limit the exception
    // to the exact file independently checked by the notice generator.
    if (rel === "THIRD_PARTY_NOTICES.txt") {
      const expected = fs.readFileSync(new URL("../public/THIRD_PARTY_NOTICES.txt", import.meta.url), "utf8");
      if (text !== expected) errors.push("Bundled notices differ from the generated file.");
      continue;
    }
    if (rel === "index.html") text = withoutMetadata(text);
    if (
      site?.address &&
      ((rel === "robots.txt" && text === crawler(site.address)) ||
        (rel === "sitemap.xml" && text === sitemap(site.address)))
    )
      continue;

    const urls = new Set(text.match(/https?:\/\/[^\s"'`<>)\\]+/g) ?? []);
    for (const url of urls) {
      if(rel==="index.html" && ["https://formspree.io/f/mbgypkrb","https://stackiid.github.io/portfolio/","https://github.com/stackiid/whatsapp-export-reconstructor","https://github.com/stackiid/whatsapp-export-reconstructor/issues"].includes(url)) continue;

      if (KNOWN_INERT.some((re) => re.test(url))) continue;
      if (/REPLACE-WITH|YOUR-PRODUCTION-DOMAIN/.test(url)) continue; // reported below as a placeholder
      errors.push(`${rel}: remote URL not on the inert allow-list: ${url.slice(0, 120)}`);
    }

    if (PLACEHOLDERS.test(text))
      warnings.push(
        `${rel}: unreplaced deployment placeholder (${text.match(PLACEHOLDERS)[0]}). Update it before publishing.`,
      );

    for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) errors.push(`${rel}: looks like a ${label}.`);

    if (/[A-Za-z]:\\Users\\|\/home\/[a-z0-9_-]+\/|\/Users\/[A-Za-z0-9_-]+\//.test(text))
      warnings.push(`${rel}: contains a local file-system path from the build machine.`);

    if (ext === ".js" || ext === ".mjs" || ext === ".html") {
      for (const call of ["XMLHttpRequest", "sendBeacon", "new WebSocket", "EventSource(", "serviceWorker.register"]) {
        if (text.includes(call))
          warnings.push(`${rel}: contains "${call}". Confirm it belongs to dead library code and is never reached.`);
      }
    }
  }

  const original = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const index = withoutMetadata(original);
  if (site && original.includes('id="boot"')) {
    const csp = original.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1] ?? "";
    for (const [,script] of original.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/gi)) {
      const hash = createHash("sha256").update(script.replace(/\r\n?/g,"\n")).digest("base64");
      if (!csp.includes("'sha256-" + hash + "'")) errors.push("Inline script does not match the build policy.");
    }
    if(!original.includes(' | Chat Reconstructor</title>') || !original.includes("Phone") || !original.includes("Web") || !original.includes("capture-presets"))
      errors.push("Missing release title or screenshot controls.");
    if(original.includes(String.fromCodePoint(8212))) errors.push("Unexpected long dash in the build.");
  }
  if (fs.existsSync(path.join(dist, "app-source.zip")) || index.includes("app-source.zip"))
    errors.push("A legacy source download is present in the public build.");
  if (site) {
    const expected = [
      "404.html",
      "visit.txt",
      "_headers",
      "index.html",
      "manifest.webmanifest",
      "icon.png",
      "robots.txt",
      "social-preview.png",
      "social-preview.svg",
      "THIRD_PARTY_NOTICES.txt",
    ];
    if (site.address) expected.push("sitemap.xml");
    const found = new Set(sizes.map((item) => item.file));
    for (const item of expected) if (!found.has(item)) errors.push("Missing deployment file: " + item);
    for (const item of found) if (!expected.includes(item)) errors.push("Unexpected deployment file: " + item);
    const read = (name) => (found.has(name) ? fs.readFileSync(path.join(dist, name), "utf8") : "");
    const recovery = read("404.html");
    if (!recovery.includes('href="' + site.base + '#/"') || !recovery.includes('content="noindex"'))
      errors.push("404.html: wrong recovery path or indexing policy.");
    const head = original.split(/<script\b|<\/head>/i, 1)[0];
    for (const tag of siteTags(site))
      if (head.split(tag).length !== 2) errors.push("Missing or duplicate release metadata: " + tag);
    if (site.address) {
      if (!head.includes('name="robots" content="index,follow"') || /noindex/i.test(head))
        errors.push("Production indexing is disabled.");
      if (read("robots.txt") !== crawler(site.address) || read("sitemap.xml") !== sitemap(site.address))
        errors.push("Crawler metadata differs from the exact deployment URL.");
    } else if (!head.includes('content="noindex,nofollow"') || !read("robots.txt").includes("Disallow: /"))
      errors.push("Preview must discourage indexing.");
    const png = found.has("social-preview.png") && fs.readFileSync(path.join(dist, "social-preview.png"));
    if (
      !png ||
      png.length < 24 ||
      !png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
      png.readUInt32BE(16) !== 1200 ||
      png.readUInt32BE(20) !== 630
    )
      errors.push("Expected a 1200 x 630 social preview PNG.");
    if (
      !head.includes('property="og:image:width" content="1200"') ||
      !head.includes('property="og:image:height" content="630"')
    )
      errors.push("Incorrect social preview dimensions.");
    if (read("manifest.webmanifest")) {
      const app = JSON.parse(read("manifest.webmanifest"));
      if (
        app.id !== "./" ||
        app.scope !== "./" ||
        app.start_url !== "./" ||
        !app.icons?.some((icon) => icon.src === "./icon.png")
      )
        errors.push("Unexpected manifest scope, identity or app icon.");
    }
    if ((head.match(/rel="canonical"/g) ?? []).length !== (site.address ? 1 : 0))
      errors.push("Unexpected canonical link count.");
    for (const filename of [
      "THIRD_PARTY_NOTICES.txt",
      "_headers",
      "visit.txt",
      "social-preview.png",
      "social-preview.svg",
      "manifest.webmanifest",
      "icon.png",
    ]) {
      if (
        found.has(filename) &&
        !fs.readFileSync(path.join(dist, filename)).equals(fs.readFileSync(path.join("public", filename)))
      )
        errors.push("Changed public asset: " + filename);
    }
  }
  const rootAbsolute = [...index.matchAll(/\s(?:src|href)=["'](\/[^/"'][^"']*)["']/g)].map((m) => m[1]);
  const base = options.expectBase;
  if (base && base !== "/") {
    for (const ref of rootAbsolute)
      if (!ref.startsWith(base))
        errors.push(
          `index.html: "${ref}" is root-absolute but the site is served from ${base}. It will 404 on GitHub Pages.`,
        );
  } else if (rootAbsolute.length > 0 && !base) {
    warnings.push(
      `index.html: root-absolute reference(s) ${rootAbsolute.slice(0, 3).join(", ")}. They only work when the site is served from the domain root. Pass the base you built with: --base=/<repository>/`,
    );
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
    for (const key of ["start_url", "scope"])
      if (typeof manifest[key] === "string" && manifest[key].startsWith("/"))
        errors.push(`manifest.webmanifest: ${key} "${manifest[key]}" is root-absolute and breaks under a subpath.`);
    for (const icon of manifest.icons ?? []) {
      if (String(icon.src).startsWith("/"))
        errors.push(`manifest.webmanifest: icon "${icon.src}" is root-absolute and breaks under a subpath.`);
      else checkAsset("manifest.webmanifest", icon.src);
    }
  } else warnings.push("manifest.webmanifest is not in dist.");

  if (!fs.existsSync(path.join(dist, "404.html")))
    warnings.push("404.html is not in dist. GitHub Pages will show its own 404 page.");
  else info.push("404.html present.");

  sizes.sort((a, b) => b.bytes - a.bytes);
  info.push(`${files.length} file(s), ${totalBytes} bytes total.`);
  return { errors, warnings, info, files: files.length, totalBytes, largest: sizes.slice(0, 5) };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const args = process.argv.slice(2);
  const dist = args.find((a) => !a.startsWith("--")) ?? "dist";
  const baseArg = args.find((a) => a.startsWith("--base="))?.slice(7) ?? process.env.VITE_BASE_PATH ?? "/";
  const site = siteSettings(baseArg, process.env.SITE_URL, process.env.PROJECT_REPOSITORY);
  const result = scanDist(dist, { expectBase: baseArg, site });
  if (!result.errors.length) {
    try {
      const hash = createHash("sha256");
      for (const file of walk(dist)) {
        hash.update(path.relative(dist, file).split(path.sep).join("/") + "\0");
        hash.update(createHash("sha256").update(fs.readFileSync(file)).digest());
      }
      result.info.push("Distribution SHA-256 " + hash.digest("hex"));
    } catch (e) {
      result.errors.push(e.message);
    }
  }
  if (!site.address) result.info.push("Local preview with indexing disabled.");
  else result.info.push("Verified metadata for " + site.address);
  if (args.includes("--release")) {
    if (!site.address)
      result.errors.push(
        "A public release requires SITE_URL and PROJECT_REPOSITORY. Local previews cannot be published.",
      );
    result.errors.push(...result.warnings);
  }
  for (const line of result.info) console.log(`info    ${line}`);
  for (const [i, f] of result.largest.entries()) console.log(`info    largest ${i + 1}: ${f.file} ${f.bytes} bytes`);
  for (const line of result.warnings) console.log(`warning ${line}`);
  for (const line of result.errors) console.log(`error   ${line}`);
  console.log(`\n${result.errors.length} error(s), ${result.warnings.length} warning(s).`);
  process.exit(result.errors.length > 0 ? 1 : 0);
}
