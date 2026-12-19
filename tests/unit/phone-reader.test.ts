import { describe, it, expect } from "vitest";
import { fragments, grouped, resolveStyle } from "@/core/reader";
import { peaks } from "@/components/VoiceNote";
import type { ChatMessage } from "@/core/types";

describe("Phone reader", () => {
  it("uses the viewer, and keeps explicit profiles independent", () => {
    expect(resolveStyle("automatic", "iPhone OS")).toBe("iphone");
    expect(resolveStyle("automatic", "Macintosh", 5)).toBe("iphone");
    expect(resolveStyle("automatic", "Android")).toBe("android");
    expect(resolveStyle("automatic", "Macintosh", 0)).toBe("neutral");
    expect(resolveStyle("modern", "iPhone")).toBe("modern");
    expect(resolveStyle("android", "iPad")).toBe("android");
  });
  it("groups only known, chronological same-sender neighbors on a resolved day", () => {
    const m = { senderId: "A", timestampIso: "2026-06-01T10:00:00" } as ChatMessage;
    expect(grouped(m, { ...m, timestampIso: "2026-06-01T10:05:00" })).toBe(true);
    for (const other of [
      { senderId: "B" },
      { timestampIso: undefined },
      { timestampIso: "2026-06-02T10:00:00" },
      { timestampIso: "2026-06-01T10:05:01" },
      { timestampIso: "2026-06-01T09:59:59" },
      { isSystemEvent: true },
    ])
      expect(grouped(m, { ...m, ...other })).toBe(false);
  });
  it("renders isolated spans as text nodes and keeps link punctuation intact", () => {
    expect(
      fragments("*مدد* _next_ ~was~ ```x_y``` https://example.test/a_b")
        .filter((p) => p.kind)
        .map((p) => p.kind),
    ).toEqual(["strong", "em", "s", "code", "url"]);
    expect(fragments("*<img>*")).toEqual([{ kind: "strong", text: "<img>" }]);
  });
  it.each([
    "**two**",
    "one_two_",
    "_ space_",
    "~end ~",
    "*hello",
    "*nested _word_*",
    "~x~y",
    "*start\nend*",
    "_x_y_",
    "* * * *",
  ])("leaves ambiguous text intact %s", (text) => expect(fragments(text)).toEqual([{ text }]));
  it("derives waveform bins only from PCM values", () => {
    expect(peaks(new Float32Array([0, -0.25, 1, 0, 0, 0]), 3)).toEqual([0.25, 1, 0]);
    expect(peaks(new Float32Array(10)).every((x) => x === 0)).toBe(true);
  });
});
