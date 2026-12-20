import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeSite, siteSettings, siteTags, sitemap, crawler } from "../../scripts/site.mjs";
import release from "../../release.json";
import { truncatedMp4 } from "../../src/core/resources";
import { fakeMp4 } from "../fixtures/samples";

const base = new URL(release.url).pathname;
describe("Pages release", () => {
  it("requires an exact HTTPS project and generates a single canonical page", () => {
    const site = siteSettings(base, release.url, release.repository);
    expect(siteTags(site)).toContain('<link rel="canonical" href="' + release.url + '" />');
    expect(sitemap(release.url).match(/<loc>/g)).toHaveLength(1);
    expect(crawler(release.url)).toContain(release.url + "sitemap.xml");
    expect(siteTags(siteSettings("/"))).toEqual([]);
  });
  it("keeps the exporter template identical when adding the public metadata", () => {
    const dir = mkdtempSync(join(tmpdir(), "reader-site-"));
    const template =
      '<script type="module">const output = "<html><head></head><body></body></html>"</script></head><body></body>';
    try {
      writeFileSync(join(dir, "404.html"), '<a href="./">Reader</a>');
      writeFileSync(join(dir, "index.html"), '<html><head><meta name="robots" content="noindex,nofollow">' + template);
      const site = siteSettings(base, release.url, release.repository);
      writeSite(dir, site);
      const result = readFileSync(join(dir, "index.html"), "utf8");
      expect(result.endsWith(template)).toBe(true);
      for (const tag of siteTags(site)) expect(result.split("<script")[0]).toContain(tag);
      expect(readFileSync(join(dir, "404.html"), "utf8")).toContain(base + "#/");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("rejects partial config, placeholder hosts, wrong paths and unsafe addresses", () => {
    for (const url of [
      undefined,
      release.url.slice(0, -1),
      release.url.replace("https:", "http:"),
      release.url + "?q=x",
      release.url + "#/",
      "https://example.org" + base,
      "https://other-owner.github.io" + base,
      "https://127.0.0.1" + base,
      "https://account:password@host.invalid" + base,
    ])
      expect(() => siteSettings(base, url, release.repository)).toThrow();
    expect(() => siteSettings(base, release.url)).toThrow();
    expect(() => siteSettings("/", release.url, release.repository)).toThrow();
    expect(() => siteSettings(base, release.url, "owner/another")).toThrow();
    expect(() => siteSettings("/../")).toThrow();
  });
  it("publishes only explicitly approved, retested output", () => {
    const read = (file: string) => readFileSync(".github/workflows/" + file + ".yml", "utf8");
    expect(read("deploy")).toContain('test "$APPROVED_SHA" = "$GITHUB_SHA"');
    expect(read("deploy")).toContain("package_pages: true");
    expect(read("validate")).toContain("if: inputs.package_pages");
    expect(read("validate")).toContain("diff -qr dist-subpath dist");
    expect(read("validate")).toContain("path: dist/");
  });
});
describe("MP4 preview checks", () => {
  const file = (second: number, extended = 16n) => {
    const bytes = Uint8Array.from(fakeMp4(48));
    const data = new DataView(bytes.buffer);
    data.setUint32(24, second);
    data.setBigUint64(32, extended);
    return new Blob([bytes]);
  };
  it("recognizes an impossible declared size before decoding", async () => {
    expect(await truncatedMp4(file(25))).toBe(true);
    expect(await truncatedMp4(file(1, 25n))).toBe(true);
    expect(await truncatedMp4(file(7))).toBe(true);
  });
  it("leaves EOF, normal and extended boxes, and other formats to the player", async () => {
    for (const blob of [file(24), file(0), file(1, 24n), new Blob(["some other kind of media"])])
      expect(await truncatedMp4(blob)).toBe(false);
  });
});
