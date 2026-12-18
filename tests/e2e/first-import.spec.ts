import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { openApp } from "./navigation";

const file = (name: string, content: string) => ({ name, buffer: Buffer.from(content), mimeType: "text/plain" });
const train = file(
  "Train times _chat.txt",
  "[21/06/2025, 10:30:00] Sam: The train leaves at noon\n[21/06/2025, 10:31:00] Jo: Meet by the clock",
);
const walk = file(
  "Weekend plans _chat.txt",
  "[22/06/2025, 11:00:00] Maya: The trail is open\n[22/06/2025, 11:01:00] Jo: Pack water",
);

async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page
      .locator("main")
      .first()
      .evaluate((main) => main.scrollWidth - main.clientWidth),
  ).toBeLessThanOrEqual(1);
}

test("the 360px action opens the picker once and reads a clear TXT offline", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const pick = page.getByRole("button", { name: "Import WhatsApp Chat" });
  await expect(pick).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#local-note")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("[data-reader]")).toHaveCount(0);
  await page.context().setOffline(true);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), pick.click()]);
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles(train);
  await expect(page.locator("[data-reader]")).toContainText("Meet by the clock");
  await expect(page.getByText("Check date order.")).toHaveCount(0);
  await page.getByRole("button", { name: "Review transcript" }).click();
  await expect(page.getByRole("heading", { name: "Import review" })).toBeVisible();
});

test("multiple chats start private, show real previews on demand and filter by sender", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles([train, walk]);
  const cards = page.locator(".chat-choice");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toBeInViewport();
  await fits(page);
  await expect(page.locator("body")).not.toContainText("Meet by the clock");
  await page.getByRole("button", { name: "Show previews" }).click();
  await expect(page.getByTestId("chat-preview")).toHaveCount(2);
  await expect(cards.filter({ hasText: "Train times" }).getByTestId("chat-preview")).toHaveText("Meet by the clock");
  await expect(cards.filter({ hasText: "Weekend plans" }).getByTestId("chat-preview")).toHaveText("Pack water");
  await page.getByRole("button", { name: "Hide previews" }).click();
  await expect(page.getByTestId("chat-preview")).toHaveCount(0);
  await page.getByRole("searchbox").fill("maya");
  await expect(cards).toHaveCount(1);
  await cards.first().click();
  await expect(page.locator("[data-reader]")).toContainText("Pack water");
});

test("unsupported backups, zero bytes and oversized text recover to another import", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page);
  const input = page.getByTestId("file-input");
  await input.setInputFiles(file("backup.crypt14", "unsupported"));
  await expect(page.getByText(/Database backups and individual media/)).toBeVisible();
  const back = page.getByRole("button", { name: "Back to import" });
  await back.click();
  await input.setInputFiles(file("empty.txt", ""));
  await expect(page.getByRole("heading", { name: "The conversation file is empty" })).toBeVisible();
  await fits(page);
  await back.click();
  await input.evaluate((el) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(32 * 1024 ** 2 + 1)], "oversized.txt"));
    (el as HTMLInputElement).files = data.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("heading", { name: "File exceeds the size limit" })).toBeVisible();
  await page.getByRole("button", { name: "Adjust limits" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await back.click();
  await input.setInputFiles(train);
  await expect(page.locator("[data-reader]")).toContainText("Meet by the clock");
});

test("phone guide, menu focus and privacy work at 320px with reduced motion and 200% text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await fits(page);
  await expect(page.locator(".archive-art")).toHaveCSS("animation-name", "none");
  const menu = page.getByRole("button", { name: "Open menu" });
  await menu.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await dialog.getByRole("button", { name: "How to export" }).click();
  await expect(page.locator("#export-guide")).toBeFocused();
  const checkGuide = async (name: string, hint: string) => {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".guide-steps")).toContainText(hint);
    await fits(page);
  };
  await checkGuide("Android", "recent attachments");
  await checkGuide("iPhone", "Save to Files");
  await checkGuide("Web", "exclude media");
  await menu.click();
  await dialog.getByRole("button", { name: "Privacy" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(menu).toBeInViewport();
});

test("source code downloads from the project path and contains only listed inputs", async ({ page, baseURL }) => {
  await openApp(page);
  const link = page.getByRole("link", { name: "Source code" }).last();
  expect(await link.evaluate((el) => (el as HTMLAnchorElement).href)).toBe(baseURL + "app-source.zip");
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  const zip = await JSZip.loadAsync(await readFile(await download.path()), { checkCRC32: true });
  const list = JSON.parse(await readFile("scripts/source-files.json", "utf8"));
  expect(new Set(Object.keys(zip.files))).toEqual(new Set(list));
  await Promise.all(list.map(async (key: string) => {
    const [actual, expected] = await Promise.all([zip.file(key)!.async("nodebuffer"), readFile(key)]);
    expect(actual.equals(expected), key).toBe(true);
  }));
});

test("reader review leads with the selected chat's date comparison", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openApp(page);
  const uncertain = file("Field notes _chat.txt", "[03/04/2025, 9:05 PM] Alex: Map\n[04/05/2025, 9:07 PM] Noor: Route");
  await page.getByTestId("file-input").setInputFiles([walk, uncertain]);
  await page.locator(".chat-choice").filter({ hasText: "Field notes" }).click();
  await expect(page.getByText("Check date order.")).toBeVisible();
  await page.getByRole("button", { name: "Review transcript" }).click();
  await expect(page.getByText(/3 April 2025/)).toBeInViewport();
  await expect(page.getByText(/4 March 2025/)).toBeInViewport();
  await fits(page);
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(page.locator("[data-reader]")).toContainText("Route");
});
