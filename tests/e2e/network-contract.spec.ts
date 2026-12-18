import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { openApp } from "./navigation";
import { ANDROID_GROUP_SAMPLE, fakeJpeg } from "../fixtures/samples";

/**
 * Contract under test: after the page and its assets have loaded, importing, reading, searching,
 * analysing, redacting and exporting an archive causes NO network request to any origin, and no
 * request to this origin beyond the initial page load. data: and blob: URLs are local and allowed.
 */

test("no network request leaves the page while an archive is imported, searched and exported", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: { url: string; phase: string }[] = [];
  const consoleProblems: string[] = [];
  let phase = "load";

  page.on("request", (r) => requests.push({ url: r.url(), phase }));
  page.on("console", (m) => {
    if (m.type() === "error" || /content security policy|refused to/i.test(m.text())) consoleProblems.push(m.text());
  });
  page.on("pageerror", (e) => consoleProblems.push(String(e)));

  await openApp(page);
  await page.getByRole("heading", { name: /Read your exported WhatsApp chats again/i }).waitFor();
  await page.waitForLoadState("networkidle");
  phase = "use";
  await page.context().setOffline(true);

  const zip = new JSZip();
  zip.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
  zip.file("IMG-20240512-WA0001.jpg", fakeJpeg(2048));
  await page.locator('[data-testid="file-input"]').setInputFiles({ name: "trip.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.generateAsync({ type: "uint8array" })) });
  await expect(page.getByRole("button", { name: /Search this conversation/i })).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: /Search this conversation/i }).click();
  await page.getByRole("searchbox", { name: "Search query" }).fill("meet");
  await expect(page.getByText(/1 result/)).toBeVisible();
  await page.getByRole("button", { name: /Back to conversation/i }).click();
  await page.getByRole("button", { name: /Open analytics/i }).click();
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await page.getByRole("button", { name: /Back to conversation/i }).click();

  await page.getByRole("button", { name: "Export conversation" }).click();
  await page.getByRole("switch", { name: "Remove phone numbers" }).click();
  await page.getByRole("button", { name: /Preview what changes/i }).click();
  await expect(page.getByRole("dialog", { name: /Redaction preview/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^CSV/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Generate CSV/ }).click();
  const csvPath = await (await download).path();
  const { readFile } = await import("node:fs/promises");
  const csv = await readFile(csvPath, "utf8");
  expect(csv).toContain("Meet at 12:30 tomorrow");
  expect(csv).not.toContain("7700 900123");

  const outside = requests.filter((r) => !r.url.startsWith("data:") && !r.url.startsWith("blob:") && new URL(r.url).origin !== origin);
  expect(outside).toEqual([]);
  const sameOriginAfterLoad = requests.filter((r) => r.phase === "use" && /^https?:/.test(r.url) && new URL(r.url).origin === origin);
  expect(sameOriginAfterLoad).toEqual([]);
  expect(consoleProblems).toEqual([]);
});
