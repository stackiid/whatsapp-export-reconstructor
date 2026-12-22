import { expect, test } from "@playwright/test";
import { openApp } from "./navigation";

test("explore the fictional chat, expand and collapse a FAQ, and change theme", async ({ page }) => {
  await openApp(page);
  const tour = page.getByRole("group", { name: "Explore reader features" });
  await tour.getByRole("button", { name: "Media" }).click();
  await expect(page.locator("#reader-sample")).toContainText("Trail map.pdf");
  await tour.getByRole("button", { name: "Saved" }).click();
  await expect(page.locator("#reader-sample")).toContainText("2 marked messages");
  const question = page.getByRole("button", { name: "Which files can I open?" });
  const answer = page.getByRole("button", { name: "Check file limits" });
  await question.click();
  await expect(question).toHaveAttribute("aria-expanded", "true");
  await expect(answer).toBeVisible();
  await question.click();
  await expect(question).toHaveAttribute("aria-expanded", "false");
  await expect(answer).toHaveCount(0);
  await expect(page.locator(".faq-answer").first()).toHaveCSS("height", "0px");
  await page.locator(".theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".theme-toggle").click();
  await expect(page.locator("html")).not.toHaveClass(/theme-shifting/);
});

test("links wait for a click and open without giving the destination a referrer or opener", async ({
  page,
  context,
}) => {
  let requests = 0;
  await context.route("https://example.invalid/**", async (route) => {
    requests++;
    await route.fulfill({ contentType: "text/html", body: "<p>Destination</p>" });
  });
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "WhatsApp Chat with Garden.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      [
        "16/04/2026, 09:20 - Ari: See https://example.invalid/meet?q=map.",
        "16/04/2026, 09:21 - Noor: garden@example.test +1 202 555 0174",
        "16/04/2026, 09:22 - Ari: javascript:alert(1) file:///images/demo.jpg",
      ].join("\n"),
    ),
  });
  const links = page.locator("[data-reader] a.reader-url");
  await expect(links).toHaveCount(3);
  await expect(links.nth(1)).toHaveAttribute("href", "mailto:garden@example.test");
  await expect(links.last()).toHaveAttribute("href", "tel:+12025550174");
  expect(requests).toBe(0);
  const opened = context.waitForEvent("page");
  await links.first().click();
  const other = await opened;
  await expect(other.getByText("Destination")).toBeVisible();
  expect(await other.evaluate(() => [document.referrer, window.opener === null])).toEqual(["", true]);
  expect(requests).toBe(1);
  await other.close();
  await expect(page.locator("[data-reader]")).toBeVisible();
});

test("rapidly reopening Export keeps its position as the chat list returns", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "WhatsApp Chat with Garden.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("16/04/2026, 09:20 - Ari: Gate\n16/04/2026, 09:21 - Noor: Garden"),
  });
  await page.getByRole("button", { name: "Export conversation", exact: true }).click();
  const pane = page.locator("[data-export-scroll]");
  await pane.evaluate(async (node) => {
    await document.fonts.ready;
    node.scrollTop = 300;
  });
  await expect(pane).toHaveJSProperty("scrollTop", 300);
  // Reopen as soon as the trigger mounts, even if the old panel is still exiting.
  await page.getByRole("button", { name: "Back to conversation", exact: true }).evaluate((button) => {
    const observer = new MutationObserver(() => {
      const trigger = document.querySelector<HTMLElement>('.desk-reader [data-open-tool="export"]');
      if (!trigger) return;
      observer.disconnect();
      trigger.click();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    (button as HTMLButtonElement).click();
  });
  await expect(page.locator('.desk[data-panel="export"] [data-export-scroll]')).toHaveJSProperty("scrollTop", 300);
});
