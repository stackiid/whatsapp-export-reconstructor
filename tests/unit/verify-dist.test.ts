import { describe, expect, it } from "vitest";
import { fs, path } from "../helpers/node";
import { scanDist } from "../../scripts/verify-dist.mjs";

/* eslint-disable @typescript-eslint/no-explicit-any */
const os: any = (globalThis as any).process.getBuiltinModule("node:os");

function dist(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dist-"));
  for (const [name, content] of Object.entries({ "assets/a.js": "", "icon.png": "<svg/>", ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

const GOOD_INDEX = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"></head><body><script type="module" src="./assets/a.js"></script></body></html>';
const GOOD_MANIFEST = JSON.stringify({ start_url: "./", scope: "./", icons: [{ src: "./icon.png" }] });

describe("verify-dist", () => {
  it("passes a clean build and reports size information", () => {
    const d = dist({ "index.html": GOOD_INDEX, "404.html": "<html></html>", "manifest.webmanifest": GOOD_MANIFEST, "assets/a.js": 'console.log("hi");' });
    const r = scanDist(d);
    expect(r.errors).toEqual([]);
    expect(r.files).toBe(5);
    expect(r.info.join(" ")).toMatch(/5 file\(s\)/);
  });

  it("fails on missing local scripts, social images and manifest icons under a project base", () => {
    const d = dist({
      "index.html": GOOD_INDEX.replace("a.js", "absent.js?v=2").replace("</head>", '<meta property="og:image" content="./preview.png"></head>'),
      "manifest.webmanifest": GOOD_MANIFEST.replace("icon.png", "logo.svg"),
    });
    const result = scanDist(d, { expectBase: "/repo/" });
    expect(result.errors).toHaveLength(3);
    expect(result.errors.join()).toMatch(/absent.js.*preview.png|preview.png.*absent.js/);
    expect(result.errors.join()).toContain("logo.svg");
  });

  it("fails when index.html is missing", () => {
    const r = scanDist(dist({ "x.txt": "x" }));
    expect(r.errors[0]).toMatch(/does not exist/);
  });

  it("flags unknown remote URLs but allows documented inert ones", () => {
    const d = dist({
      "index.html": GOOD_INDEX,
      "manifest.webmanifest": GOOD_MANIFEST,
      "assets/a.js": 'const a="http://www.w3.org/2000/svg"; const b="https://react.dev/errors/31"; const c="https://tracker.example.net/collect";',
    });
    const r = scanDist(d);
    expect(r.errors.filter((e: string) => e.includes("tracker.example.net"))).toHaveLength(1);
    expect(r.errors.some((e: string) => e.includes("w3.org") || e.includes("react.dev"))).toBe(false);
  });

  it("flags root-absolute references only when they cannot work under the stated base", () => {
    const d = dist({ "index.html": GOOD_INDEX.replace("./assets/a.js", "/assets/a.js"), "manifest.webmanifest": GOOD_MANIFEST });
    expect(scanDist(d, { expectBase: "/repo/" }).errors.join()).toMatch(/root-absolute but the site is served from \/repo\//);
    expect(scanDist(d, { expectBase: "/" }).errors).toEqual([]);
    const ok = dist({ "index.html": GOOD_INDEX.replace("./assets/a.js", "/repo/assets/a.js"), "manifest.webmanifest": GOOD_MANIFEST });
    expect(scanDist(ok, { expectBase: "/repo/" }).errors).toEqual([]);
    expect(scanDist(d).warnings.join()).toMatch(/root-absolute reference/);
  });

  it("flags another-origin loads, source maps, secrets and a root-absolute manifest", () => {
    const d = dist({
      "index.html": GOOD_INDEX.replace("<body>", '<body><script src="https://cdn.example.com/x.js"></script>'),
      "manifest.webmanifest": JSON.stringify({ start_url: "/", scope: "./", icons: [{ src: "/icon.png" }] }),
      "assets/a.js.map": "{}",
      "assets/a.js": 'const k="ghp_' + "a".repeat(36) + '";',
    });
    const text = scanDist(d).errors.join("\n");
    expect(text).toMatch(/loads another origin/);
    expect(text).toMatch(/source map shipped/);
    expect(text).toMatch(/GitHub token/);
    expect(text).toMatch(/start_url "\/"/);
    expect(text).toMatch(/icon "\/icon.png"/);
  });

  it("warns about unreplaced placeholders and missing 404 or manifest", () => {
    const d = dist({ "index.html": GOOD_INDEX, "sitemap.xml": "<loc>https://REPLACE-WITH-PRODUCTION-DOMAIN/</loc>" });
    const w = scanDist(d).warnings.join("\n");
    expect(w).toMatch(/placeholder/);
    expect(w).toMatch(/404.html is not in dist/);
    expect(w).toMatch(/manifest.webmanifest is not in dist/);
  });

  it("requires lang and viewport", () => {
    const d = dist({ "index.html": "<html><body></body></html>", "manifest.webmanifest": GOOD_MANIFEST });
    const e = scanDist(d).errors.join("\n");
    expect(e).toMatch(/no lang attribute/);
    expect(e).toMatch(/no viewport/);
  });

  it("the repository's own public files pass the subpath and placeholder rules", () => {
    const publicDir = path.join((globalThis as any).process.cwd(), "public");
    const d = dist({ "index.html": GOOD_INDEX });
    for (const f of ["manifest.webmanifest", "404.html", "icon.png"]) fs.copyFileSync(path.join(publicDir, f), path.join(d, f));
    const r = scanDist(d, { expectBase: "/export-reconstructor/" });
    expect(r.errors).toEqual([]);
  });
});
