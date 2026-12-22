import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import sharp from "sharp";
import { video, voice } from "../fixtures/av";
import { openApp } from "./navigation";

const still = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#128c7e" } });

async function openZip(page: Page, files: Record<string, Buffer>) {
  await openApp(page);
  const zip = new JSZip();
  const rows = Object.entries(files).map(([name, bytes], i) => {
    zip.file(name, bytes);
    const author = i % 2 ? "Rosa" : "Ana";
    const caption =
      name === "wide.png" ? "\nThis caption needs to wrap inside the edges of the photo.".repeat(2) : "";
    return "14/07/2025, 13:0" + i + " - " + author + ": " + name + " (file attached)" + caption;
  });
  zip.file("_chat.txt", ["14/07/2025, 12:59 - Rosa: Here you go", ...rows].join("\n"));
  await page.getByTestId("file-input").setInputFiles({
    name: "Weekend.zip",
    mimeType: "application/zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
}

test("media bubbles follow photo proportions, wrap captions and keep stickers compact", async ({ page }) => {
  await openZip(page, {
    "tall.png": await still(450, 1000).png().toBuffer(),
    "wide.png": await still(720, 405).png().toBuffer(),
    "STI-01.webp": await still(512, 512).webp().toBuffer(),
  });
  // Bring each lazy preview into view before measuring its final dimensions.
  const checkFrame = async (record: number, aspect: number) => {
    const row = page.locator('[data-record="' + record + '"]');
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator("img")).toBeVisible();
    await expect
      .poll(() => row.locator("img").evaluate((el) => el.clientWidth / el.clientHeight))
      .toBeCloseTo(aspect, 1);
    const photo = (await row.locator("img").boundingBox())!;
    const frame = (await row.locator(".bubble").boundingBox())!;
    const meta = (await row.locator(".bubble-meta").boundingBox())!;
    expect(frame.width - photo.width).toBeLessThanOrEqual(7);
    expect(meta.x + meta.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
    if (record === 4) {
      expect(photo.width).toBeLessThanOrEqual(136);
      expect(photo.width).toBeGreaterThanOrEqual(103);
      await expect(row.locator(".sticker")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    }
    if (record === 2) expect(meta.y + meta.height).toBeLessThanOrEqual(photo.y + photo.height);
    else expect(meta.y).toBeGreaterThanOrEqual(photo.y + photo.height - 1);
  };
  await checkFrame(4, 1);
  await checkFrame(3, 16 / 9);
  await checkFrame(2, 0.45);
});

test("video preview decodes a paused local frame, plays inline and downloads the original", async ({ page }) => {
  const supported = await page.evaluate(() =>
    document.createElement("video").canPlayType('video/webm; codecs="vp8"'),
  );
  await openZip(page, { "VID-01.webm": video });
  const row = page.locator('[data-record="2"]');
  if (!supported) {
    await expect(row.getByRole("button", { name: "Download original" })).toBeVisible();
    return;
  }
  const player = row.locator("video");
  await expect(player).toHaveJSProperty("videoWidth", 160);
  await expect(player).toHaveJSProperty("paused", true);
  await expect(row.locator(".video-stage")).toHaveAttribute("data-ready", "true");
  await expect
    .poll(() =>
      player.evaluate((node: HTMLVideoElement) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        if (node.readyState < 2 || node.seeking) return 0;
        ctx.drawImage(node, 0, 0);
        return ctx.getImageData(80, 40, 1, 1).data[1];
      }),
    )
    .toBeGreaterThan(100);
  const original = page.waitForEvent("download");
  await row.getByRole("button", { name: /Download original/ }).click();
  expect(await readFile(await (await original).path())).toEqual(video);
  await row.getByRole("button", { name: "Play video inline" }).click();
  await expect(player).toHaveJSProperty("paused", false);
  await row.getByRole("button", { name: "Return to video preview" }).click();
  await expect(player).toHaveJSProperty("paused", true);
  await row.getByRole("button", { name: "Open video in viewer" }).click();
  await expect(page.getByRole("dialog", { name: "Media viewer" }).locator("video")).toBeVisible();
});

test("Opus voice note exposes its duration and seek control before playback", async ({ page }) => {
  const supported = await page.evaluate(() => document.createElement("audio").canPlayType("audio/ogg; codecs=opus"));
  await openZip(page, { "PTT-test.opus": voice });
  const row = page.locator('[data-record="2"]');
  await expect(row.getByRole("button", { name: /Download original/ })).toBeVisible();
  if (!supported) return;
  await expect(row.locator("audio")).toHaveJSProperty("paused", true);
  const seek = row.getByRole("slider", { name: "Seek voice note" });
  await expect(seek).toBeEnabled();
  await expect.poll(() => seek.evaluate((el: HTMLInputElement) => Number(el.max))).toBeCloseTo(2, 1);
  await seek.fill("1");
  await expect.poll(() => row.locator("audio").evaluate((el: HTMLAudioElement) => el.currentTime)).toBeCloseTo(1, 1);
});
