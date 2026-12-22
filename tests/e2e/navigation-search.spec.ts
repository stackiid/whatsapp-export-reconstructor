import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { cancelWhenVisible, openApp } from "./navigation";
import JSZip from "jszip";
import sharp from "sharp";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const transcript = (name: string, text: string) => ({
  name: name + " _chat.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
const lines = (n: number) => Array.from({ length: n }, (_, i) => "13/05/2024, 12:20 - Noor: Route card " + (i + 1)).join("\n");
async function point(page: Page) {
  return page.locator("[data-reader]").evaluate((root) => {
    const top = root.getBoundingClientRect().top;
    const row = [...root.querySelectorAll('[id^="msg-"]')].find((el) => el.getBoundingClientRect().bottom > top)!;
    return { id: row.id, offset: Math.round(row.getBoundingClientRect().top - top) };
  });
}
async function jump(page: Page, number: number) {
  await button(page, "Jump").click();
  await page.getByLabel("Record number").fill(String(number));
  await button(page, "Go").click();
  await expect(page.locator('[data-record="' + number + '"]')).toBeInViewport();
}
async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test("1,201 hits across two chats, page versus all, cross-chat navigation and exact return", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles([transcript("East", lines(600)), transcript("West", lines(601))]);
  await button(page, "Search all conversations").click();
  const query = page.getByLabel("Search query");
  await query.fill('"route card"');
  await expect(page.getByText("1,201 results", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit]")).toHaveCount(50);
  await button(page, "Last page").click();
  await expect(page.locator("[data-hit]")).toHaveCount(1);
  const last = page.locator('[data-hit="1201"]');
  await expect(last).toContainText("West");
  await button(page, "Select page (1)").click();
  await expect(page.getByText("1 selected in 1 chat", { exact: true })).toBeVisible();
  await button(page, "Select all (1,201)").click();
  await expect(page.getByText("1,201 selected in 2 chats", { exact: true })).toBeVisible();
  await expect(button(page, "Export selected · East (600)")).toBeVisible();
  await expect(button(page, "Export selected · West (601)")).toBeVisible();
  await button(page, "Clear selection").click();
  await last.click();
  await expect(page.locator('[data-record="601"]')).toBeInViewport();
  await expect(button(page, "Next")).toBeDisabled();
  await button(page, "Open media gallery").click();
  await button(page, "Back to conversation").click();
  await expect(page.locator('[data-record="601"]')).toBeInViewport();
  await button(page, "Previous").click();
  await expect(page.locator('[data-record="600"]')).toBeInViewport();
  await button(page, "Next").click();
  await button(page, "Return to results").click();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect(query).toHaveValue('"route card"');
  await button(page, "Previous").click();
  const middle = page.locator('[data-hit="1175"]');
  await middle.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const scroll = await page.locator("[data-results]").evaluate((el) => el.scrollTop);
  await middle.click();
  await button(page, "Return to results").click();
  await expect(middle).toBeFocused();
  expect(Math.abs((await page.locator("[data-results]").evaluate((el) => el.scrollTop)) - scroll)).toBeLessThan(2);
  await button(page, "Back to conversation").click();
  await expect(page.getByRole("button", {name: /Conversation details and participants/})).toContainText("East");
  expect(page.url()).not.toContain("route");
});

test("100,000 records, bounded middle and end jumps, cancellation and original reading position", async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles(transcript("Long", lines(100000)));
  await expect(page.locator('[data-record="100000"]')).toBeInViewport({ timeout: 90000 });
  await expect(button(page, "Jump to latest message")).toHaveCount(0);
  await button(page, "Dismiss").click();
  await jump(page, 25000);
  await button(page, "Jump to latest message").click();
  await expect(page.locator('[data-record="100000"]')).toBeInViewport();
  await expect(page.locator('[id^="msg-"]')).toHaveCount(96);
  await jump(page, 50000);
  await expect(page.locator('[id^="msg-"]')).toHaveCount(96);
  await expect(page.locator('[data-record="1"]')).toHaveCount(0);
  const start = await point(page);
  await button(page, "Search this conversation").click();
  await cancelWhenVisible(page, "Cancel search");
  await page.getByLabel("Search query").fill("Route");
  await expect(page.getByText("Counting cancelled")).toBeVisible();
  await expect(page.locator("[data-hit]")).toHaveCount(0);
  await button(page, "Restart search").click();
  await expect(page.getByText("100,000 results", { exact: true })).toBeVisible();
  await button(page, "Last page").click();
  await page.locator('[data-hit="100000"]').click();
  await expect(page.locator('[data-record="100000"]')).toBeInViewport();
  await button(page, "Return to results").click();
  await button(page, "Back to conversation").click();
  await expect.poll(() => point(page)).toEqual(start);
  await button(page,"Jump").click();
  await button(page, "First message").click();
  await expect(page.locator('[data-record="1"]')).toBeInViewport();
});

test("month navigation, first record on a repeated day, offline links and documents", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.context().setOffline(true);
  const days = Array.from(
    { length: 30 },
    (_, i) =>
      "13/" + String(1 + (i % 12)).padStart(2, "0") + "/" + (2020 + Math.floor(i / 12)) + ", 08:00 - Noor: Month " + (i + 1),
  );
  days.push(
    "13/01/2020, 10:10 - Noor: See https://example.invalid/notes",
    "13/06/2022, 11:20 - Noor: agenda.pdf (file attached)",
  );
  await page.getByTestId("file-input").setInputFiles(transcript("Dates", days.join("\n")));
  await button(page, "Open analytics").click();
  await page.getByRole("combobox", { name: "Month with imported records" }).click();
  await page.getByRole("option", { name: /January 2020/ }).click();
  await button(page, "2020-01-13, 2 records, open first record").click();
  await expect(page.locator('[data-record="1"] .flash-target')).toBeInViewport();
  await button(page, "Open media gallery").click();
  await page.getByRole("button",{name:/^Links [0-9]/}).click();
  const address = page.locator("[data-gallery-scroll]").getByRole("link", { name: "https://example.invalid/notes" });
  await expect(address).toHaveAttribute("href", "https://example.invalid/notes");
  await expect(address).toHaveAttribute("rel", /noreferrer/);
  await address.locator("xpath=ancestor::article").getByRole("button", { name: "View message" }).click();
  await expect(page.locator('[data-record="31"]')).toBeInViewport();
  await button(page, "Open media gallery").click();
  await page.getByRole("button",{name:/^Documents [0-9]/}).click();
  await page.locator("[data-gallery-scroll]").getByText("agenda.pdf", { exact: true }).click();
  await expect(page.locator('[data-record="32"]')).toBeInViewport();
  expect(requests).toEqual([]);
});

test("a changing image, resize, window shifts and gallery preserve the top row and offset", async ({ page }) => {
  await openApp(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const zip = new JSZip();
  const messages = Array.from(
    { length: 350 },
    (_, i) =>
      "13/05/2024, 09:40 - Noor: A long entry that wraps on a small screen and changes height in landscape. Row " + (i + 1),
  );
  const filename = "IMG-20240513-WA0001.png";
  messages[169] = "13/05/2024, 09:40 - Noor: " + filename + " (file attached)";
  zip.file("Archive _chat.txt", messages.join("\n"));
  zip.file(
    filename,
    await sharp({ create: { width: 300, height: 160, channels: 3, background: "#999" } })
      .png()
      .toBuffer(),
  );
  await page
    .getByTestId("file-input")
    .setInputFiles({ name: "demo.zip", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) });
  await button(page, "Dismiss").click();
  await jump(page, 170);
  const img = page.locator('[data-record="170"] img');
  await expect(img).toBeInViewport();
  await page.locator('[data-record="171"]').evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.locator("[data-reader]").evaluate((el) => el.scrollBy(0, 9));
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const start = await point(page);
  await img.evaluate((el) => (el.style.height = "290px"));
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await expect.poll(() => point(page)).toEqual(start);
  await page.setViewportSize({ width: 800, height: 360 });
  await expect.poll(() => point(page)).toEqual(start);
  await button(page, "Open media gallery").click();
  await button(page, "Back to conversation").click();
  await expect.poll(() => point(page)).toEqual(start);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await expect.poll(() => point(page)).toEqual(start);
  await checkLayout(page);
  const root = page.locator("[data-reader]");
  const offset = () => page.locator("[data-record]").first().getAttribute("data-record").then(Number);
  const initial = await offset();
  await root.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(offset).toBeGreaterThan(initial);
  const advanced = await offset();
  await root.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect.poll(offset).toBeLessThan(advanced);
  await expect(page.locator("[data-record]")).toHaveCount(96);
});

test("same participant, separate alignment and intact mixed-script highlighting", async ({ page }) => {
  await openApp(page);
  await page.setViewportSize({ width: 320, height: 700 });
  const src = "13/05/2024, 10:00 - Noor: سفر Cafe\u0301 👩🏽‍💻";
  await page
    .getByTestId("file-input")
    .setInputFiles([transcript("East", src), transcript("West", src + "\n13/05/2024, 10:02 - Noor: End")]);
  await page.getByRole("button", { name: /^East direct/ }).click();
  await page.getByRole("button", {name: /Conversation details and participants/}).click();
  await page.getByRole("listitem").filter({has:page.getByLabel("Local label for Noor")}).getByRole("button",{name:"This is me"}).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".bubble-out")).toHaveCount(1);
  await button(page, "Back to conversation library").click();
  await page.getByRole("button", { name: /^West direct/ }).click();
  await button(page, "Dismiss").click();
  await expect(page.locator(".bubble-out")).toHaveCount(0);
  await button(page, "Back to conversation library").click();
  await page.getByRole("button", { name: /^East direct/ }).click();
  await expect(page.locator(".bubble-out")).toHaveCount(1);
  await button(page, "Search this conversation").click();
  await page.getByLabel("Search query").fill("cafe 💻 سفر");
  await expect(page.locator("[data-hit] mark")).toHaveText(["سفر", "Cafe\u0301", "👩🏽‍💻"]);
  await checkLayout(page);
  await page.locator("[data-hit]").click();
  await expect(page.locator(".bubble-body mark")).toHaveText(["سفر", "Cafe\u0301", "👩🏽‍💻"]);
  await checkLayout(page);
});

test("a scoped export contains every hit from just that chat, with original names", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles([transcript("East", lines(600)), transcript("West", lines(601))]);
  await page.getByRole("button", { name: /^West direct/ }).click();
  await page.getByRole("button", {name: /Conversation details and participants/}).click();
  await page.getByLabel("Local label for Noor").fill("Local only");
  await page.keyboard.press("Escape");
  await jump(page, 1);
  await expect(page.locator('[data-record="1"]')).toContainText("Local only");
  await button(page, "Search this conversation").click();
  await button(page, "All 2 conversations").click();
  await page.getByLabel("Search query").fill("route");
  await button(page, "Select all (1,201)").click();
  await button(page, "Export selected · West (601)").click();
  await page.getByRole("button", { name: /^JSON/ }).click();
  const ready = page.waitForEvent("download");
  await page.getByRole("button", { name: /Generate JSON/ }).click();
  const raw = await readFile(await (await ready).path(), "utf8");
  expect(raw).not.toContain("Local only");
  const data = JSON.parse(raw);
  expect(data.messages).toHaveLength(601);
  expect(data.messages[600]).toMatchObject({ senderName: "Noor", body: "Route card 601" });
});
