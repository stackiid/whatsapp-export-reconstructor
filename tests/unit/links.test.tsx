import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { addresses, destination } from "@/core/links";
import { LinkedText } from "@/components/LinkedText";

describe("message addresses", () => {
  it("keeps original offsets and punctuation in localized and formatted messages", () => {
    const body =
      "🌱 (https://example.test/path_(draft)?x=1&k=2), www.example.test. *example.pk/page*، hi+tag@example.test +92 (321) 555-1234";
    const found = [...addresses(body)];
    expect(found.map((a) => a.href)).toEqual([
      "https://example.test/path_(draft)?x=1&k=2",
      "https://www.example.test/",
      "https://example.pk/page",
      "mailto:hi%2Btag@example.test",
      "tel:+923215551234",
    ]);
    for (const { start, text } of found) expect(body.slice(start, start + text.length)).toBe(text);
    expect(destination("tel:+1 202 555 0174")).toBe("tel:+12025550174");
    expect(destination("mailto:me@example.test")).toBe("mailto:me@example.test");
  });

  it("never creates relative URLs, script handlers, disguised hosts or attachment links", () => {
    for (const value of [
      "data:text/html,hello",
      "https://trust.me@evil.test",
      "javascript:alert(1)",
      "blob:fake",
      "file:///tmp/file",
      "https://a.test/\u202ecom",
      "https://t.test/\u0000",
      "https:///test",
      "//test.com",
      "../site",
      "note.txt", "script.js", "manual.md",
      "image.jpeg",
      "mailto:me@example.test?bcc=you@example.test",
      "tel:123",
    ]) {
      expect(destination(value)).toBeUndefined();
    }
  });

  it("preserves matches inside links and escapes markup without embedding images", () => {
    const text = "see https://example.test/path and <img src=x>";
    const html = renderToStaticMarkup(<LinkedText text={text} ranges={[[12, 19]]} />);
    expect(html).toContain('href="https://example.test/path"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain('target="_blank"');
    expect(html).toMatch(/<mark[^>]*>example<\/mark>/);
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
  });
});
