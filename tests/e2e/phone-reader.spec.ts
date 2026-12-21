import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import sharp from "sharp";
import { openApp } from "./navigation";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const file = (name: string, lines: string[]) => ({
  name: name + " _chat.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(lines.join("\n")),
});
const lines = [
  "16/04/2026, 08:00 - Ana: *Morning* _all_",
  "16/04/2026, 08:01 - Ana: one_two_ ~later~",
  "16/04/2026, 08:02 - Ali: کہاں؟ 👩🏽‍💻 See you at 10.",
  "16/04/2026, 08:03 - Noor: https://example.test/" + "x".repeat(68),
  "16/04/2026, 08:04 - Ana: This message was deleted",
  "16/04/2026, 08:05 - Ali: IMG-20260416-WA0013.jpg (file attached)",
  "16/04/2026, 08:06 - Noor: Bring a map",
  "16/04/2026, 08:07 - Ana: See you there!",
];
async function frame(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}
async function layout(page: Page) {
  await frame(page);
  const issues = await page.evaluate(() => {
    const problems: string[] = [];
    const root = document.querySelector("[data-reader]")!.getBoundingClientRect();
    const bar = document.querySelector(".reader-tools")!.getBoundingClientRect();
    if (root.bottom > bar.top + 1 || bar.bottom > innerHeight + 1 || root.height < 80) problems.push("occluded reader");
    for (const el of document.querySelectorAll<HTMLElement>(".bubble-body,.reader-top,.reader-tools,[data-reader]")) {
      if (el.scrollWidth > el.clientWidth + 2) problems.push(el.className);
    }
    for (const body of document.querySelectorAll<HTMLElement>(".bubble-body")) {
      const span = body.querySelector("span[dir]"),
        meta = body.querySelector(".bubble-meta")!;
      if (!span) continue;
      const time = meta.getBoundingClientRect();
      for (const line of span.getClientRects()) {
        if (
          line.right > time.left + 2 &&
          line.left < time.right - 2 &&
          line.bottom > time.top + 4 &&
          line.top < time.bottom - 4
        )
          problems.push("timestamp overlap");
      }
    }
    return problems;
  });
  expect(issues).toEqual([]);
}
test("phone styles preserve records, full text, labels, grouping and unobscured controls", async ({ page }) => {
  test.setTimeout(100000);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await page.setViewportSize({ width: 360, height: 800 });
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles(file("Walk", lines));
  const rows = page.locator("[data-record]");
  await expect(rows).toHaveCount(8);
  await expect(page.locator(".bubble-out")).toHaveCount(0);
  await expect(rows.nth(0).locator("strong")).toHaveText("Morning");
  await expect(rows.nth(1).locator(".sender-name")).toHaveCount(0);
  await expect(rows.nth(4).locator(".deletion")).toHaveCount(1);
  await expect(rows.nth(5).getByRole("button", { name: "Link a file" })).toBeVisible();
  await button(page, "Which participant are you?").click();
  await page
    .getByRole("listitem")
    .filter({ has: page.getByLabel("Local label for Ana") })
    .getByRole("button", { name: "This is me" })
    .click();
  await button(page, "Close dialog").click();
  await expect(page.locator(".bubble-out")).toHaveCount(4);
  const contents = () =>
    page
      .locator("[data-record] [id^=msg-]")
      .evaluateAll((elements) => elements.map((el) => [el.id, el.querySelector(".bubble-body")?.textContent]));
  const before = await contents();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const profile of ["Android", "iPhone", "Modern", "Automatic"]) {
    for (const color of ["Light", "Dark"]) {
      await button(page, "Conversation options").click();
      await button(page, profile).click();
      await button(page, color).click();
      await button(page, "Close dialog").click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", color.toLowerCase());
      if (profile !== "Automatic")
        await expect(page.locator(".phone-reader")).toHaveAttribute("data-style", profile.toLowerCase());
      expect(await contents()).toEqual(before);
      if (profile === "Modern" || profile === "Automatic") continue;
      for (const [width, height] of [
        [320, 700],
        [360, 800],
        [390, 844],
        [430, 920],
        [800, 360],
        [360, 330],
      ]) {
        await page.setViewportSize({ width, height });
        await layout(page);
      }
      await page.setViewportSize({ width: 320, height: 700 });
      await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
      await layout(page);
      await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
    }
  }
  await button(page, "Conversation options").click();
  await page.getByRole("switch", { name: "View original text" }).check();
  await button(page, "Close dialog").click();
  await expect(rows.first().locator(".bubble-body")).toContainText("*Morning* _all_");
  await expect(rows.first().locator("strong")).toHaveCount(0);
});

test("long press selects, copies original text in order and opens a scoped export", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => (document.body.dataset.clip = text) },
    }),
  );
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles(file("Walk", lines));
  const last = page.locator('[data-record="8"]');
  await last.getByRole("button", { name: "Message actions" }).click();
  await page.getByText(/^Original text ·/).click();
  await expect(page.locator("details pre")).toContainText(lines[7]);
  await button(page, "Bookmark").click();
  await button(page, "Close dialog").click();
  await button(page, "Saved").click();
  await expect(page.getByRole("dialog")).toContainText("See you there!");
  await button(page, "Close dialog").click();
  await last.locator(".bubble-body > span[dir]").click({ delay: 630 });
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  await page.locator('[data-record="1"]').getByRole("button", { name: "Select message" }).click();
  await button(page, "Copy selection").click();
  await expect(page.locator("body")).toHaveAttribute("data-clip", "*Morning* _all_\nSee you there!");
  await button(page, "Copy with context").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-clip",
    /08:00.*Ana: \*Morning\* _all_\n.*08:07.*Ana: See you there!/,
  );
  await button(page, "Export selected").click();
  await expect(page.getByText("Selected (2)", { exact: true })).toBeVisible();
});

test("photo swipe, two-pointer zoom, visible alternatives and close keep the conversation in place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  const zip = new JSZip(),
    records: string[] = [];
  for (let i = 1; i <= 6; i++) {
    const name = "IMG-20260416-WA000" + i + ".png";
    records.push("16/04/2026, 10:0" + i + " - Ana: " + name + " (file attached)");
    zip.file(
      name,
      await sharp({ create: { width: 300, height: 240, channels: 3, background: { r: 20 * i, g: 160, b: 130 } } })
        .png()
        .toBuffer(),
    );
  }
  zip.file("_chat.txt", records.join("\n"));
  await page.getByTestId("file-input").setInputFiles({
    name: "Album.zip",
    mimeType: "application/zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  const open = button(page, "Open IMG-20260416-WA0006.png in viewer");
  await expect(open).toBeInViewport();
  await frame(page);
  const offset = () => open.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  const start = await offset();
  await open.click();
  const surface = page.locator("[data-photo]");
  const pointer = async (kind: string, id: number, x: number) =>
    surface.dispatchEvent(kind, { pointerId: id, pointerType: "touch", clientX: x, clientY: 250, bubbles: true });
  await expect(surface.locator("img")).toHaveAttribute("alt", /0006/);
  await pointer("pointerdown", 2, 70);
  await pointer("pointerup", 2, 300);
  await expect(surface.locator("img")).toHaveAttribute("alt", /0005/);
  await pointer("pointerdown", 3, 110);
  await pointer("pointerdown", 4, 200);
  await pointer("pointermove", 4, 290);
  await expect(button(page, "Reset zoom")).toHaveText("200%");
  await pointer("pointerup", 4, 290);
  await pointer("pointerup", 3, 110);
  await button(page, "Reset zoom").click();
  await button(page, "Zoom in").click();
  await expect(button(page, "Reset zoom")).toHaveText("150%");
  await button(page, "Next attachment").click();
  await expect(button(page, "Reset zoom")).toHaveText("100%");
  await button(page, "Close viewer").click();
  await expect.poll(offset).toBe(start);
});

test("library offers resume, keyboard resize keeps search visible and returning preserves the row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openApp(page);
  const cards = Array.from({ length: 160 }, (_, i) => "16/04/2026, 09:15 - Noor: Checkpoint " + (i + 1));
  await page.getByTestId("file-input").setInputFiles([file("Morning", cards), file("Evening", lines)]);
  const enter = () => page.getByRole("button", { name: /^Morning / }).click();
  await enter();
  await button(page, "Dismiss").click();
  await expect(page.locator('[data-record="160"]')).toBeInViewport();
  await button(page, "Jump").click();
  await page.getByLabel("Record number").fill("85");
  await button(page, "Go").click();
  await expect(page.locator('[data-record="85"]')).toBeInViewport();
  await button(page, "Back to conversation library").click();
  await enter();
  await page.getByRole("button",{name:/^Resume reading/}).click();
  await expect(button(page, "Jump to latest message")).toBeVisible();
  await frame(page);
  const row = () =>
    page
      .locator("[data-reader]")
      .evaluate((root) =>
        [...root.querySelectorAll("[data-record]")]
          .find((el) => el.getBoundingClientRect().bottom > root.getBoundingClientRect().top)
          ?.getAttribute("data-record"),
      );
  const start = await row();
  await button(page, "Search this conversation").click();
  const input = page.getByLabel("Search query");
  await input.fill("Checkpoint");
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, get: () => 290 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await frame(page);
  await expect(page.locator("[data-hit]").first()).toBeVisible();
  expect(await input.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(290);
  expect(await page.locator("[data-results]").evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
    291,
  );
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, "height");
    viewport.dispatchEvent(new Event("resize"));
  });
  await button(page, "Back to conversation").click();
  await expect.poll(row).toBe(start);
});
