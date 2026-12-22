import { test, expect, type Page } from "@playwright/test";
import { openApp } from "./navigation";

const phone = "+1 202 555 0174";
async function loadGroup(page: Page) {
  await page.setViewportSize({ width: 1536, height: 729 });
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "WhatsApp Chat with Riverside Community Garden Planning and Weekend Activities.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      Array.from(
        { length: 78 },
        (_, i) => "16/04/2026, 08:31 - " + (i === 73 ? phone : "Garden member " + (i + 1)) + ": Welcome to the garden!",
      ).join("\n"),
    ),
  });
  await expect(page.locator(".desk-chat")).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test("long chat names leave the date in view, and only the reader has a sidebar", async ({ page }) => {
  await loadGroup(page);
  const chat = page.locator(".desk-chat");
  await expect(chat).toHaveCSS("cursor", "pointer");
  await expect(chat.locator(".desk-heading bdi")).toHaveCSS("text-overflow", "ellipsis");
  await expect(chat.locator(".desk-source bdi")).toHaveCSS("text-overflow", "ellipsis");
  await expect(page.locator("button svg, a svg")).toHaveCount(0);
  await expect(chat.locator(".fa-users")).toHaveCSS("font-family", /FA Solid/);
  for (const width of [1536, 1024, 860]) {
    await page.setViewportSize({ width, height: 729 });
    await expect
      .poll(() =>
        chat.evaluate((row) => {
          const date = row.querySelector("time")!;
          const box = row.querySelector(".desk-row-text")!;
          return (
            date.getBoundingClientRect().right <= row.getBoundingClientRect().right &&
            box.scrollWidth <= box.clientWidth + 1
          );
        }),
      )
      .toBe(true);
  }
  const sidebar = page.locator(".desk-list, .desk-rail, nav[aria-label=Primary], main + nav");
  await page.getByRole("button", { name: "Search this conversation" }).click();
  await expect(page.getByLabel("Search query")).toBeVisible();
  await expect(sidebar).toHaveCount(0);
  await page.getByRole("button", { name: "Back to conversation", exact: true }).click();
  await page.getByRole("button", { name: "Import another", exact: true }).click();
  await expect(page.locator(".home-hero")).toBeVisible();
  await expect(sidebar).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with 1 open chat" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Settings & privacy" })).toBeVisible();
  await expect(sidebar).toHaveCount(0);
});

test("participant lookup filters formatted phone digits, labels and empty results without changing identity", async ({
  page,
}) => {
  await loadGroup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".phone-identity").click();
  const search = page.getByLabel("Search participants");
  const rows = page.locator("[data-people] li");
  await expect(search).toBeFocused();
  await expect(rows).toHaveCount(78);
  await search.fill("2025550174");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(phone);
  await rows.getByRole("button", { name: "This is me" }).click();
  await rows.getByRole("textbox").fill("Garden host");
  await search.fill("host");
  await expect(rows.getByRole("button", { name: "This is you" })).toHaveAttribute("aria-pressed", "true");
  await search.fill("unknown participant");
  await expect(rows).toContainText("No matching participants");
  await page.getByRole("button", { name: "Clear participant search" }).click();
  await expect(rows).toHaveCount(78);
  await search.fill("۵۵۵-۰۱۷۴");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.locator(".phone-identity").click();
  await expect(search).toHaveValue("");
  expect(page.url()).not.toContain("0174");
});

test("header and Home hero share one viewport across phones, landscape and desktop", async ({ page }) => {
  await openApp(page);
  const fold = page.locator(".home-fold");
  await expect(fold).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
    [1536, 729],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        fold.evaluate((el) => {
          const hero = el.querySelector(".home-hero")!;
          const action = el.querySelector(".home-pick .btn")!.getBoundingClientRect();
          return (
            Math.abs(el.getBoundingClientRect().height - innerHeight) <= 1 &&
            hero.getBoundingClientRect().bottom <= innerHeight + 1 &&
            hero.scrollHeight <= hero.clientHeight + 1 &&
            hero.scrollWidth <= hero.clientWidth + 1 &&
            action.bottom <= innerHeight &&
            action.top >= 0
          );
        }),
      )
      .toBe(true);
  }
});

test("the header and footer share a mark, animated navigation and a round theme switch", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openApp(page);
  const logos = page.locator(".home-logo img");
  await expect(logos).toHaveCount(2);
  await expect(logos.first()).toHaveAttribute("src", /^data:image\/png;base64,/);
  expect(await logos.last().getAttribute("src")).toBe(await logos.first().getAttribute("src"));
  expect(await page.locator('link[rel="icon"]').getAttribute("href")).toMatch(/^data:image\/png;base64,/);
  const toggle = page.locator(".theme-toggle");
  const box = await toggle.boundingBox();
  expect(box?.width).toEqual(box?.height);
  expect(box!.width).toBeGreaterThanOrEqual(40);
  await expect(toggle).toHaveCSS("border-radius", "50%");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const nav of [".desk-links", ".home-foot nav"]) {
    const link = page.locator(nav).getByRole("button", { name: "Privacy" });
    expect(await link.evaluate((el) => getComputedStyle(el, "::after").transitionProperty)).toContain("transform");
    await link.hover();
    await expect.poll(() => link.evaluate((el) => new DOMMatrix(getComputedStyle(el, "::after").transform).a)).toBe(1);
  }
});

test("the double chevron floats above the toolbar without using a slot", async ({ page }) => {
  await loadGroup(page);
  await page.setViewportSize({ width: 390, height: 790 });
  const jump = page.getByRole("button", { name: "Jump to latest message" });
  const reader = page.locator("[data-reader]");
  await expect(page.locator('[data-record="78"]')).toBeInViewport();
  await reader.evaluate((el) => (el.scrollTop = 0));
  await expect(jump).toBeInViewport();
  await expect(jump).toHaveText("");
  await expect(jump.locator(".fa-angles-down")).toBeVisible();
  await expect(page.locator(".reader-tools .jump-latest")).toHaveCount(0);
  // Wait for the entrance scale to finish before comparing screen coordinates.
  await jump.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)).then(() => {}));
  const diameter = await jump.evaluate(() => matchMedia("(pointer: coarse)").matches ? 36 : 34);
  const arrow = (await jump.boundingBox())!;
  const pane = (await reader.boundingBox())!;
  expect(arrow.height).toBe(diameter);
  expect(arrow.width).toBe(diameter);
  expect(arrow.y + arrow.height).toBeLessThan(pane.y + pane.height);
  expect(arrow.x + arrow.width).toBeGreaterThan(pane.x + pane.width - 32);
  await jump.click();
  await expect(page.locator('[data-record="78"]')).toBeInViewport();
  await expect(jump).toHaveCount(0);
});

test("custom choices support keyboard, touch and dismissal on a narrow screen", async ({ page, isMobile }) => {
  await loadGroup(page);
  await page.getByRole("button", { name: "Manage files", exact: true }).click();
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByText("Sort and filter", { exact: true }).click();
  const sort = page.getByRole("combobox", { name: "Sort by" });
  await sort.press("Enter");
  const popup = page.getByRole("listbox");
  await expect(popup).toBeInViewport({ ratio: 1 });
  await expect(popup.getByRole("option", { selected: true })).toHaveText("Import date (newest first)");
  await sort.press("End");
  await sort.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(sort).toHaveText("Import date (newest first)");
  await sort.press("m");
  await sort.press("Enter");
  await expect(sort).toHaveText("Message count");
  const status = page.getByRole("combobox", { name: "Archive status" });
  await status.click();
  const option = page.getByRole("option", { name: "Warnings" });
  if (isMobile) await option.tap();
  else await option.click();
  await expect(status).toHaveText("Warnings");
  await status.click();
  await page.mouse.click(6, 8);
  await expect(popup).toHaveCount(0);
});
