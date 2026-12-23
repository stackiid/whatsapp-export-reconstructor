import JSZip from "jszip";
import { video, voice } from "../fixtures/av";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { openApp } from "./navigation";

async function download(page: Page, name: RegExp) {
  const ready = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  return readFile(await (await ready).path());
}

test("chat presets keep the selection and rasterize at the requested size", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "WhatsApp Chat with Lake.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "13/05/2025, 09:12 - Rosa: Morning from the pier\n13/05/2025, 09:13 - Maya: Wonderful view\n13/05/2025, 09:14 - Rosa: See you here",
    ),
  });
  await page.getByRole("button", { name: "Export conversation", exact: true }).click();
  await page.getByRole("button", { name: /Web screenshot/ }).click();
  await expect(page.locator("#scale")).toHaveValue("3");
  const web = await download(page, /Generate PNG/);
  expect(await sharp(web).metadata()).toMatchObject({format:"png",width:2880,height:2160});
  expect((await sharp(web).stats()).channels[0].stdev).toBeGreaterThan(5);
  await page.getByRole("button", { name: /Phone screenshot/ }).click();
  await expect(page.locator("#scale")).toHaveCSS("appearance", "none");
  await page.getByRole("button", { name: "Preview layout", exact: true }).click();
  const preview = page.locator('img[alt^="Export layout preview"]');
  await expect(preview).toBeVisible();
  const xml = await preview.evaluate(async (img) => (await fetch((img as HTMLImageElement).src)).text());
  expect(xml).toContain('viewBox="0 0 390 844"');
  expect(xml).toContain("Morning from the pier");
  expect(xml).toContain("See you here");
  const png = await download(page, /Generate PNG/);
  expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 1170, height: 2532 });
  expect((await sharp(png).stats()).channels[0].stdev).toBeGreaterThan(5);
  await page.getByRole("button", { name: /^PDF/ }).click();
  const pdf = (await download(page, /Generate PDF/)).toString("latin1");
  expect(pdf).toContain("/Width 1170 /Height 2532");
  expect(pdf).toContain("/MediaBox [0 0 292.5 633]");
});

test("partial history and date controls work from a keyboard", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "WhatsApp Chat with River.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "03/04/2025, 09:12 - Jo: Morning from the pier\n04/05/2025, 09:13 - Sal: Wonderful view\n04/05/2025, 09:14 - Jo: See you here",
    ),
  });
  const review = page.getByRole("button", { name: /Review transcript/ }).first();
  await review.click();
  const check = page.getByRole("checkbox", { name: /only part of the history/ }).first();
  await expect(check).toHaveCSS("appearance", "none");
  await check.press("Space");
  await expect(check).toBeChecked();
  const dmy = page.getByRole("radio", { name: "DD/MM", exact: true }).first();
  await dmy.press("ArrowRight");
  const mdy = page.getByRole("radio", { name: "MM/DD", exact: true }).first();
  await expect(mdy).toBeFocused();
  await expect(mdy).toBeChecked();
});

test("static media previews use opt-in local frames and drop them when media is excluded", async ({ page }) => {
  await openApp(page);
  const zip = new JSZip();
  zip.file(
    "_chat.txt",
    "14/07/2025, 12:59 - Rosa: Here you go\n14/07/2025, 13:01 - Ana: VID-01.webm (file attached)\n14/07/2025, 13:02 - Rosa: PTT-test.opus (file attached)",
  );
  zip.file("VID-01.webm", video);
  zip.file("PTT-test.opus", voice);
  await page
    .getByTestId("file-input")
    .setInputFiles({
      name: "Weekend.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
  await page.getByRole("button", { name: "Export conversation", exact: true }).click();
  await page.getByRole("button", { name: /Phone screenshot/ }).click();
  await page.getByRole("button", { name: /^SVG/ }).click();
  const frames = page.getByRole("switch", { name: "Video frames and voice waveforms" });
  await expect(frames).not.toBeChecked();
  await frames.click();
  const rendered = (await download(page, /Generate SVG/)).toString("utf8");
  const supported = await page.evaluate(() =>
    document.createElement("video").canPlayType('video/webm; codecs="vp8"'),
  );
  if (supported) expect(rendered).toContain("data:image/jpeg;base64,");
  else expect(rendered).toContain("VID-01.webm");
  expect(rendered).toMatch(/Audio · |PTT-test\.opus/);
  await page.getByRole("switch", { name: "Include media", exact: true }).click();
  const textOnly = (await download(page, /Generate SVG/)).toString("utf8");
  expect(textOnly).not.toMatch(/data:image|Audio · /);
  expect(textOnly).toContain("VID-01.webm");
});
