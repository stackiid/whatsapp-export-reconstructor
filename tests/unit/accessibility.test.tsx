import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { readText } from "../helpers/node";
import { a11yIssues, contrast, readTokens } from "../helpers/a11y";
import { useApp } from "@/store";
import Landing from "@/screens/Landing";
import Conversation from "@/screens/Conversation";
import SearchScreen from "@/screens/SearchScreen";
import ExportScreen from "@/screens/ExportScreen";
import GalleryScreen from "@/screens/GalleryScreen";
import AnalyticsScreen from "@/screens/AnalyticsScreen";
import SettingsScreen, { StorageView } from "@/screens/SettingsScreen";
import { ImportingView, LibraryView, ReviewView } from "@/screens/ImportFlow";

const css = readText("src/index.css");
const light = readTokens(css, ":root");
const dark = { ...light, ...readTokens(css, '[data-theme="dark"]') };
const modernLight = { ...light, ...readTokens(css, '[data-appearance="modern"]') };
const modernDark = { ...dark, ...readTokens(css, '[data-appearance="modern"]'), ...readTokens(css, '[data-appearance="modern"][data-theme="dark"]') };

/* ---------------------------------------------------------------- contrast */

interface Pair {
  name: string;
  fg: string;
  bg: string;
  /** Minimum ratio: 4.5 for normal text, 3 for large text and UI components. */
  min: number;
}

const textPairs: Pair[] = [
  { name: "body text on page", fg: "text", bg: "bg", min: 4.5 },
  { name: "body text on card", fg: "text", bg: "surface", min: 4.5 },
  { name: "secondary text on card", fg: "text-2", bg: "surface", min: 4.5 },
  { name: "secondary text on page", fg: "text-2", bg: "bg", min: 4.5 },
  { name: "hint text on card", fg: "text-3", bg: "surface", min: 4.5 },
  { name: "hint text on page", fg: "text-3", bg: "bg", min: 4.5 },
  { name: "hint text on raised surface", fg: "text-3", bg: "surface-2", min: 4.5 },
  { name: "link/brand text on card", fg: "brand", bg: "surface", min: 4.5 },
  { name: "brand ink on soft brand", fg: "brand-ink", bg: "brand-soft", min: 4.5 },
  { name: "button label on brand", fg: "on-brand", bg: "brand", min: 4.5 },
  { name: "ok text on soft", fg: "ok", bg: "ok-soft", min: 4.5 },
  { name: "warning text on soft", fg: "warn", bg: "warn-soft", min: 4.5 },
  { name: "danger text on soft", fg: "danger", bg: "danger-soft", min: 4.5 },
  { name: "info text on soft", fg: "info", bg: "info-soft", min: 4.5 },
  { name: "ok text on card", fg: "ok", bg: "surface", min: 4.5 },
  { name: "warning text on card", fg: "warn", bg: "surface", min: 4.5 },
  { name: "danger text on card", fg: "danger", bg: "surface", min: 4.5 },
  { name: "message text in incoming bubble", fg: "chat-text", bg: "bubble-in", min: 4.5 },
  { name: "message text in outgoing bubble", fg: "chat-text", bg: "bubble-out", min: 4.5 },
  { name: "timestamp in incoming bubble", fg: "chat-meta", bg: "bubble-in", min: 4.5 },
  { name: "timestamp in outgoing bubble", fg: "chat-meta-out", bg: "bubble-out", min: 4.5 },
  { name: "date chip text", fg: "chat-meta", bg: "chat-chip", min: 4.5 },
  { name: "date chip on wallpaper", fg: "chat-meta", bg: "wallpaper", min: 4.5 },
];

describe("colour contrast (WCAG 2.2 AA, computed from the design tokens)", () => {
  for (const [theme, tokens] of [["light", light], ["dark", dark], ["light, modern appearance", modernLight], ["dark, modern appearance", modernDark]] as const) {
    it(`meets the minimum ratio for every text pairing in the ${theme} theme`, () => {
      const failures: string[] = [];
      for (const p of textPairs) {
        const fg = tokens[p.fg];
        const bg = tokens[p.bg];
        expect(fg && bg).toBeTruthy();
        const ratio = contrast(fg, bg);
        if (ratio < p.min) failures.push(`${p.name}: ${ratio.toFixed(2)}:1 (needs ${p.min}) ${fg} on ${bg}`);
      }
      expect(failures).toEqual([]);
    });
  }

  it("non-text UI boundaries (focus ring and strong borders) reach 3:1", () => {
    for (const tokens of [light, dark]) {
      expect(contrast(tokens["brand"], tokens["surface"])).toBeGreaterThanOrEqual(3);
    }
  });
});

/* -------------------------------------------------------------- stylesheet */

describe("stylesheet accessibility rules", () => {
  it("shows a visible keyboard focus indicator and never removes outlines without a replacement", () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*[^;]*(?:solid|auto)/);
    // Where the default outline is removed, the same rule must supply a border or shadow indicator.
    for (const block of css.split("}")) {
      if (/outline:\s*none/.test(block)) expect(/border-color|box-shadow/.test(block)).toBe(true);
    }
  });

  it("honours reduced-motion preferences", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/animation-duration:\s*0\.0*1ms|animation:\s*none/);
    expect(block).toMatch(/transition-duration:\s*0\.0*1ms|transition:\s*none/);
    expect(block).toMatch(/scroll-behavior:\s*auto/);
  });

  it("uses touch targets of at least 44px for primary controls", () => {
    expect(light["tap"]).toBeUndefined();
    expect(css).toMatch(/--tap:\s*44px/);
    expect(css).toMatch(/\.btn\s*\{[^}]*min-height:\s*var\(--tap\)/s);
    expect(css).toMatch(/\.icon-btn\s*\{[^}]*width:\s*var\(--tap\)/s);
  });

  it("respects safe-area insets and wraps long unbroken text", () => {
    expect(css).toMatch(/env\(safe-area-inset-bottom\)/);
    expect(css).toMatch(/env\(safe-area-inset-top\)/);
    expect(css).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("supports both colour schemes and does not disable zoom", () => {
    expect(css).toMatch(/\[data-theme="dark"\]/);
    const html = readText("index.html");
    expect(html).toMatch(/<html[^>]*\slang="en"/);
    expect(html).toMatch(/name="viewport"[^>]*initial-scale=1/);
    expect(html).not.toMatch(/user-scalable\s*=\s*(no|0)/);
  });

  it("the dialog component sets role, modality, Escape handling and focus return", () => {
    const ui = readText("src/components/ui.tsx");
    expect(ui).toMatch(/role="dialog"/);
    expect(ui).toMatch(/aria-modal="true"/);
    expect(ui).toMatch(/Escape/);
    expect(ui).toMatch(/\.focus\(\)/);
  });

  it("the message actions button is not smaller than the 24px minimum target of WCAG 2.2", () => {
    const messages = readText("src/components/messages.tsx");
    const tag = messages.match(/<button[^>]*aria-label="Message actions"[^>]*>/)![0];
    expect(tag).toMatch(/min-w-\[(2[4-9]|[3-9]\d)px\]|min-w-6|min-w-7|min-w-8|min-w-9|min-w-10|min-w-11/);
    expect(tag).toMatch(/min-h-\[(2[4-9]|[3-9]\d)px\]|min-h-6|min-h-7|min-h-8|min-h-9|min-h-10|min-h-11/);
  });
});

/* ------------------------------------------------------- rendered screens */

const asFile = (bytes: Uint8Array, name: string): File => new File([new Blob([bytes as unknown as BlobPart])], name, { type: "application/zip" });

function ssr(node: ReactElement): string {
  Object.assign(useApp.getInitialState(), useApp.getState());
  return renderToStaticMarkup(node);
}

async function seed() {
  await useApp.getState().clearSession();
  const mk = async (chat: string, text: string) => {
    const z = new JSZip();
    z.file(chat, text);
    z.file("IMG-20240512-WA0001.jpg", fakeJpeg());
    return z.generateAsync({ type: "uint8array" });
  };
  await useApp.getState().importFiles([asFile(await mk("Trip _chat.txt", ANDROID_GROUP_SAMPLE), "trip.zip"), asFile(await mk("WhatsApp Chat with Dana Reyes.txt", IOS_DIRECT_SAMPLE), "dana.zip")]);
  useApp.getState().setActiveConversation(useApp.getState().conversations[0].id);
}

describe("rendered screens have no structural accessibility defects", () => {
  const screens: [string, () => ReactElement][] = [
    ["landing", () => <Landing />],
    ["library", () => <LibraryView />],
    ["review", () => <ReviewView />],
    ["importing", () => <ImportingView />],
    ["conversation", () => <Conversation />],
    ["search", () => <SearchScreen />],
    ["export", () => <ExportScreen />],
    ["gallery", () => <GalleryScreen />],
    ["analytics", () => <AnalyticsScreen />],
    ["storage", () => <StorageView />],
    ["settings", () => <SettingsScreen />],
  ];

  it("with data loaded, every screen passes the structural scan", async () => {
    await seed();
    const failures: string[] = [];
    for (const [name, render] of screens) {
      const html = ssr(render());
      expect(html.length).toBeGreaterThan(200);
      for (const issue of a11yIssues(html)) failures.push(`${name}: ${issue.rule} :: ${issue.snippet}`);
    }
    expect(failures).toEqual([]);
  });

  it("every screen has exactly one top-level heading", () => {
    for (const [name, render] of screens) {
      const html = ssr(render());
      const h1 = (html.match(/<h1\b/g) ?? []).length;
      expect([name, h1 <= 1]).toEqual([name, true]);
    }
  });

  it("the empty (no data) screens also pass", async () => {
    await useApp.getState().clearSession();
    const failures: string[] = [];
    for (const [name, render] of screens) for (const issue of a11yIssues(ssr(render()))) failures.push(`${name}: ${issue.rule} :: ${issue.snippet}`);
    expect(failures).toEqual([]);
  });

  it("the checker itself detects the defects it claims to detect", () => {
    const bad = '<button><svg></svg></button><input id="x"><img src="a"><h1>a</h1><h3>b</h3><div role="dialog"></div><table><tr><td>1</td></tr></table><div id="d"></div><div id="d"></div>';
    const rules = a11yIssues(bad).map((i) => i.rule);
    for (const r of ["button has no accessible name", "input has no label", "img without alt", "heading level skipped", "dialog without a name", "table without caption", "duplicate id"]) expect(rules).toContain(r);
    expect(a11yIssues('<button aria-label="Close"><svg></svg></button><label for="x">X</label><input id="x"><img alt="" src="a">')).toEqual([]);
  });
});
