// A local build has no public address. A release requires a confirmed site AND repository.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

export function siteSettings(base, address, project) {
  if (!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)?$/.test(base))
    throw Error("Use / or /repository/ as the base path.");
  if (!address && !project) return { base };
  if (!address || !project || !/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(project))
    throw Error("Set both SITE_URL and PROJECT_REPOSITORY (owner/repository).");
  const site = new URL(address);
  if (
    site.protocol !== "https:" ||
    site.port ||
    site.username ||
    site.password ||
    site.search ||
    site.hash ||
    !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(site.hostname) ||
    site.pathname !== base ||
    site.href !== address ||
    /(?:^|\.)(?:test|invalid|local|example|localhost|example\.(?:org|net|com))$/i.test(site.hostname) ||
    /^(?:\d+\.){3}\d+$/.test(site.hostname) ||
    /replace-with-|your-production-domain/i.test(site.hostname)
  )
    throw Error(
      "SITE_URL must be the confirmed public HTTPS address with the exact base path and trailing slash.",
    );
  const [owner, repo] = project.split("/");
  if (base !== "/" && base !== "/" + repo + "/") throw Error("Base path and repository name disagree.");
  if (site.hostname.endsWith(".github.io")) {
    const host = owner.toLowerCase() + ".github.io";
    if (site.hostname !== host || base !== (repo.toLowerCase() === host ? "/" : "/" + repo + "/"))
      throw Error("Pages address and repository disagree.");
  }
  return { base, address, repository: "https://github.com/" + project };
}

export function siteTags(config) {
  if (!config.address) return [];
  return [
    '<link rel="canonical" href="' + config.address + '" />',
    '<meta property="og:url" content="' + config.address + '" />',
    '<meta name="project-repository" content="' + config.repository + '" />',
    '<meta property="og:image" content="' + config.address + 'social-preview.png" />',
    '<meta name="twitter:image" content="' + config.address + 'social-preview.png" />',
  ];
}
export function sitemap(url) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>' +
    url +
    "</loc></url>\n</urlset>\n"
  );
}
export function crawler(url) {
  return "User-agent: *\nAllow: /\nSitemap: " + url + "sitemap.xml\n";
}
// Bind the finished inline module to this build. The static page still works offline.
function protect(document, publicSite) {
  if (!document.includes('id="boot"') && !document.includes("<title>Page not found")) return document;
  const redirect = publicSite
    ? `<script>if(location.protocol==="http:"&&!["localhost","127.0.0.1","[::1]"].includes(location.hostname)){location.replace("https:"+location.href.slice(5))}</script>`
    : "";
  const hash = (script) =>
    "'sha256-" + createHash("sha256").update(script.replace(/\r\n?/g, "\n")).digest("base64") + "'";
  const scripts = [...(redirect + document).matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) =>
    hash(m[1]),
  );
  const policy =
    "script-src " + (scripts.join(" ") || "'none'") + "; object-src 'none'; base-uri 'none'; form-action 'none'";
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + policy + '" />';
  // Metadata must remain ahead of the first script for social readers and the verifier.
  return document.replace("<head>", "<head>\n    " + meta).replace("</head>", redirect + "</head>");
}
export function writeSite(dir, config) {
  const read = (name) => readFileSync(join(dir, name), "utf8");
  const put = (name, text) => writeFileSync(join(dir, name), text);
  put("404.html", protect(read("404.html").replace('href="./"', 'href="' + config.base + '#/"'), config.address));
  // Vite puts the large inlined module in the head. Stream the small boot
  // status first so it can paint while the offline application arrives.
  const document = read("index.html");
  const moduleIndex = document.indexOf('<script type="module"');
  const endHead = document.lastIndexOf("</head>");
  const endBody = document.lastIndexOf("</body>");
  if (moduleIndex >= 0 && moduleIndex < endHead && endBody > endHead && document.includes('id="boot"')) {
    put(
      "index.html",
      document.slice(0, moduleIndex) +
        document.slice(endHead, endBody) +
        document.slice(moduleIndex, endHead) +
        document.slice(endBody),
    );
  }
  if (!config.address) {
    put("index.html", protect(read("index.html"), false));
    rmSync(join(dir, "sitemap.xml"), { force: true });
    return;
  }
  const html = read("index.html");
  // Single-file builds inline the exporter, which contains its own HTML
  // document as a JS string. Only edit markup before the first script.
  const split = html.search(/<script\b|<\/head>/i);
  if (split < 0) throw Error("No HTML head.");
  const head = html
    .slice(0, split)
    .replace(/<meta (?:property="og:image"|name="twitter:image") [^>]*>/g, "")
    .replace('content="noindex,nofollow"', 'content="index,follow"');
  put("index.html", protect(head + siteTags(config).join("\n") + "\n" + html.slice(split), true));
  put("robots.txt", crawler(config.address));
  put("sitemap.xml", sitemap(config.address));
}
