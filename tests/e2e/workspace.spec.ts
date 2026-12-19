import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import sharp from "sharp";
import { openApp } from "./navigation";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) => page.locator(".desk-chat").filter({ hasText: name });
const identity = (page: Page) => page.getByRole("button", { name: /Conversation details and participants/ });
const resize = async (page: Page, width: number, height: number, mode: string) => {
  await page.setViewportSize({ width, height });
  await expect(page.locator(".desk")).toHaveAttribute("data-mode", mode);
  await expect
    .poll(() =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "body,.desk,.desk-panel,.desk-list,[data-reader],[data-results],[data-export-scroll],[data-gallery-scroll]",
          ),
        ].every((e) => e.scrollWidth <= e.clientWidth + 1),
      ),
    )
    .toBe(true);
};
async function load(page: Page, width = 1366) {
  await page.setViewportSize({ width, height: 844 });
  await openApp(page);
  const txt = (name: string, speakers: string[]) => ({
    name: name + " _chat.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      Array.from(
        { length: 160 },
        (_, i) => "16/04/2026, 08:20 - " + speakers[i % speakers.length] + ": SecretRoute " + (i + 1),
      ).join("\n"),
    ),
  });
  const archive = new JSZip();
  archive.file(
    "South _chat.txt",
    "16/04/2026, 08:30 - Ali: IMG-20260416-WA0006.png (file attached)\n16/04/2026, 08:31 - Noor: https://example.test/south",
  );
  archive.file(
    "IMG-20260416-WA0006.png",
    await sharp({ create: { width: 80, height: 40, channels: 3, background: "green" } })
      .png()
      .toBuffer(),
  );
  await page.getByTestId("file-input").setInputFiles([
    txt("East", ["Ana", "Noor"]),
    txt("West", ["Noor", "Ana", "Ari"]),
    {
      name: "Postcards.zip",
      mimeType: "application/zip",
      buffer: await archive.generateAsync({ type: "nodebuffer" }),
    },
  ]);
  await expect(page.locator(".chat-choice")).toHaveCount(3);
  await expect(page.getByTestId("chat-preview")).toHaveCount(0);
  await page.locator(".chat-choice").filter({ hasText: "East" }).click();
  await expect(identity(page)).toContainText("East");
}
async function point(page: Page) {
  return page.locator("[data-reader]").evaluate((root) => {
    const top = root.getBoundingClientRect().top;
    const el = [...root.querySelectorAll('[id^="msg-"]')].find((e) => e.getBoundingClientRect().bottom > top)!;
    return [el.id, Math.round(el.getBoundingClientRect().top - top)];
  });
}
test("workspace archive filters, hidden previews, marks and resume", async ({ page }) => {
  await load(page);
  await expect(page.locator(".desk-chat")).toHaveCount(3);
  await expect(page.getByTestId("chat-preview")).toHaveCount(0);
  await button(page, "Show previews").click();
  await expect(row(page, "East")).toContainText("SecretRoute 160");
  await button(page, "Hide previews").click();
  await expect(page.getByTestId("chat-preview")).toHaveCount(0);
  await button(page, "Groups").click();
  await expect(page.locator(".desk-chat")).toHaveCount(1);
  await expect(row(page, "West")).toBeVisible();
  await button(page, "With media").click();
  await expect(page.locator(".desk-chat")).toHaveCount(1);
  await expect(row(page, "Postcards.zip")).toBeVisible();
  await button(page, "Marked").click();
  await expect(page.getByText("No matching chats")).toBeVisible();
  await button(page, "Message actions").last().click();
  await button(page, "Bookmark").click();
  await button(page, "Close dialog").click();
  await expect(row(page, "East")).toBeVisible();
  await button(page, "All").click();
  await button(page, "Jump").click();
  await page.getByLabel("Record number").fill("80");
  await button(page, "Go").click();
  await expect(page.locator('[data-record="80"]')).toBeInViewport();
  const start = await point(page);
  await row(page, "West").click();
  await expect(identity(page)).toContainText("West");
  await expect(row(page, "East")).toContainText("Resume");
  await row(page, "East").click();
  await expect.poll(() => point(page)).toEqual(start);
});
test("workspace phone to tablet and desktop preserves selection, chat, gallery and reading position", async ({
  page,
}) => {
  await load(page, 390);
  await page.locator('[data-record="160"] .bubble-body > span[dir]').click({ delay: 630 });
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  for (const [width, height, mode] of [
    [320, 680, "single"],
    [768, 1024, "single"],
    [1024, 768, "split"],
    [1366, 850, "wide"],
    [1920, 1080, "wide"],
  ] as const) {
    await resize(page, width, height, mode);
    await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
    await expect(page.locator(".desk-list")).toHaveCount(mode === "single" ? 0 : 1);
  }
  await page.keyboard.press("Escape");
  await page.getByLabel("Find a chat").fill("east");
  await button(page, "Jump").click();
  await page.getByLabel("Record number").fill("75");
  await button(page, "Go").click();
  await expect(page.locator('[data-record="75"]')).toBeInViewport();
  const start = await point(page);
  await resize(page, 390, 844, "single");
  await expect(page.locator('[data-record="75"]')).toBeInViewport();
  await resize(page, 1920, 1080, "wide");
  await expect.poll(() => point(page)).toEqual(start);
  await expect(page.getByLabel("Find a chat")).toHaveValue("east");
  await button(page, "Clear chat search").click();
  await row(page, "Postcards").click();
  await button(page, "Open media gallery").click();
  await page.getByRole("button", { name: /^Links 1/ }).click();
  for (const [width, height, mode] of [
    [1024, 768, "split"],
    [768, 1024, "single"],
    [320, 680, "single"],
    [1366, 850, "wide"],
  ] as const) {
    await resize(page, width, height, mode);
    await expect(page.getByRole("button", { name: /^Links 1/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-gallery-scroll]")).toContainText("example.test/south");
  }
  await button(page, "Back to conversation").click();
  await button(page, "Open media gallery").click();
  await expect(page.getByRole("button", { name: /^Links 1/ })).toHaveAttribute("aria-pressed", "true");
});
test("workspace keyboard navigation, match stepping and browser history keep names and text private", async ({
  page,
}) => {
  await load(page);
  await page.keyboard.press("Control+k");
  const query = page.getByLabel("Find a chat");
  await expect(query).toBeFocused();
  await query.fill("west");
  await query.press("Enter");
  await expect(identity(page)).toContainText("West");
  await button(page, "Clear chat search").click();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(identity(page)).not.toContainText("West");
  await page.goBack();
  await expect(identity(page)).toContainText("West");
  await page.goForward();
  await expect(identity(page)).not.toContainText("West");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(identity(page)).toContainText("West");
  await page.keyboard.press("Control+Shift+f");
  const search = page.getByLabel("Search query");
  await expect(search).toBeFocused();
  await search.fill("SecretRoute");
  await expect(page.locator("[data-hit]").first()).toBeVisible();
  await page.keyboard.press("F3");
  await expect(page.locator("[data-current-match]")).toHaveAttribute("data-record", "1");
  await page.keyboard.press("F3");
  await expect(page.locator("[data-current-match]")).toHaveAttribute("data-record", "2");
  await page.keyboard.press("Shift+F3");
  await expect(page.locator("[data-current-match]")).toHaveAttribute("data-record", "1");
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("SecretRoute");
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await button(page, "Keyboard shortcuts").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Previous or next filtered chat");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Keyboard shortcuts")).toBeFocused();
  await expect(identity(page)).toContainText("West");
  const publicState = await page.evaluate(() =>
    [location.href, JSON.stringify(history.state), JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(
      " ",
    ),
  );
  expect(publicState).not.toMatch(/west|east|SecretRoute|noor|Postcards/i);
  await page.reload();
  await expect(page.getByTestId("file-input")).toBeAttached();
  await expect(page.locator(".desk")).toHaveCount(0);
});

test("workspace Back dismisses filters first and preserves the active result, search and export scroll", async ({
  page,
}) => {
  await load(page, 390);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(identity(page)).not.toContainText("East");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(identity(page)).toContainText("East");
  await button(page, "Search this conversation").click();
  const search = page.getByLabel("Search query");
  await search.fill("SecretRoute");
  const hits = page.locator("[data-hit]:enabled");
  await expect(hits.first()).toBeVisible();
  const filters = page.getByRole("button", { name: /^Search filters,/ });
  await filters.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(filters).toBeFocused();
  await expect(search).toHaveValue("SecretRoute");
  await hits.nth(12).click();
  const match = page.locator("[data-current-match]");
  await expect(match).toHaveAttribute("data-record", "13");
  await page.goBack();
  await expect(hits.nth(12)).toBeInViewport();
  await page.goBack();
  await expect(identity(page)).toContainText("East");
  await expect(match).toHaveCount(0);
  await page.goForward();
  await expect(search).toHaveValue("SecretRoute");
  await page.goForward();
  await expect(match).toHaveAttribute("data-record", "13");
  await button(page, "Return to results").click();
  await button(page, "Back to conversation").click();
  await resize(page, 1366, 850, "wide");
  await button(page, "Search this conversation").click();
  await search.fill("secretroute");
  await expect(hits.first()).toBeVisible();
  const results = page.locator("[data-results]");
  await results.evaluate((el) => (el.scrollTop = 330));
  await button(page, "Back to conversation").click();
  await button(page, "Search this conversation").click();
  await expect.poll(() => results.evaluate((el) => el.scrollTop)).toBe(330);
  await button(page, "Back to conversation").click();
  const tools = button(page, "Export conversation");
  await tools.focus();
  await page.keyboard.press("Enter");
  const form = page.locator("[data-export-scroll]");
  await form.evaluate((el) => (el.scrollTop = 225));
  await page.keyboard.press("Escape");
  await expect(tools).toBeFocused();
  await tools.click();
  await expect.poll(() => form.evaluate((el) => el.scrollTop)).toBe(225);
});
