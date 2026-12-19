import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { openApp } from "./navigation";

test("measures initial load and opens a 1,000-record synthetic chat", async ({ page }, info) => {
  const zip = new JSZip();
  const records = Array.from({ length: 1000 }, (_, i) => `[21/06/2025, 12:05:00] Sam: Record ${i + 1}`);
  zip.file("Example _chat.txt", records.join("\n"));
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  await openApp(page);
  await expect(page.getByRole("heading", { name: /Read your exported WhatsApp chats again/i })).toBeVisible();
  const timing = await page.evaluate(async () => {
    const faces = await document.fonts.load('16px "Figtree Variable"');
    await document.fonts.ready;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return { loadMs: Math.round(nav.loadEventEnd), readyMs: Math.round(performance.now()), fonts: faces.length };
  });
  expect(timing.fonts).toBeGreaterThan(0);
  const started = await page.evaluate(() => performance.now());
  await page.getByTestId("file-input").setInputFiles({ name: "example.zip", mimeType: "application/zip", buffer });
  await expect(page.getByRole("button", { name: /Search this conversation/i })).toBeVisible();
  await expect(page.locator('[data-record="1000"]')).toBeInViewport();
  const importMs = Math.round((await page.evaluate(() => performance.now())) - started);
  await page.getByRole("button", { name: "Jump", exact: true }).click();
  await page.getByRole("button", { name: "First message", exact: true }).click();
  await expect(page.getByText(/1,?000 records reconstructed from Example/)).toBeVisible();
  await expect(page.getByText("Record 1", { exact: true })).toBeVisible();
  process.stdout.write(`BASELINE ${JSON.stringify({ profile: info.project.name, ...timing, importMs })}\n`);
});
