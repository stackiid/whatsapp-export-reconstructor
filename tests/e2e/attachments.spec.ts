import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { openApp } from "./navigation";
import { fakeMp4 } from "../fixtures/samples";

const sampleImage = (background: string) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background } })
    .png({ compressionLevel: 0 })
    .toBuffer();

test("review equal-size candidates, preserve original bytes, and undo a choice", async ({ page }) => {
  await openApp(page);

  const first = await sampleImage("#abcdef"),
    second = await sampleImage("#fedcba");
  expect(first.length).toBe(second.length);
  const zip = new JSZip();
  const name = "IMG-20240512-WA0001.png";
  zip.file(
    "_chat.txt",
    [
      "13/05/2024, 11:03 - Asha: Hello",
      "13/05/2024, 11:04 - Bilal: " + name + " (file attached)",
      "Keep this caption",
      "13/05/2024, 11:05 - Asha: A photo",
      "13/05/2024, 11:06 - Bilal: <Media omitted>",
    ].join("\n"),
  );
  zip.file("a/" + name, first);
  zip.file("b/" + name, second);
  await page
    .getByTestId("file-input")
    .setInputFiles({
      name: "photos.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
  await page
    .getByRole("button", { name: /Open media gallery/i })
    .first()
    .click();
  await page.getByRole("button", { name: "Review attachments" }).click();
  const compare = page.getByRole("button", { name: "Compare 2 files" });
  await compare.click();
  await page.getByRole("button", { name: "Link b/" + name, exact: true }).click();
  await page.getByRole("button", { name: "Your links" }).click();
  await expect(page.getByText("Linked by you", { exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download original" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(name);
  expect(await readFile((await download.path())!)).toEqual(second);
  await page.getByRole("button", { name: "Counts", exact: true }).click();
  const [summary] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download counts only" }).click(),
  ]);
  const report = await readFile((await summary.path())!, "utf8");
  expect(report).not.toMatch(/Asha|Bilal|caption|\.png|photos|2024/);
  expect(report).toContain("Linked by user · 1");
  await page.getByRole("button", { name: "Undo link" }).click();
  await page.getByRole("button", { name: "Review attachments" }).click();
  await expect(compare).toBeVisible();
  await page
    .getByLabel("Choose from device")
    .first()
    .setInputFiles({ name: "recovered.png", mimeType: "image/png", buffer: first });
  await page.getByRole("button", { name: "Your links" }).click();
  await expect(page.getByText("File added by you", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Attachment views" })
    .getByRole("button", { name: /^Linked [0-9]/ })
    .click();
  const open = page.locator("[data-gallery-scroll]").getByRole("button", { name: /^Open recovered\.png/ });
  await expect(open.locator("img")).toBeVisible();
  await page.evaluate(() => {
    const active = new Set<string>();
    Object.assign(window, { phase4Active: active });
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const u = create(blob);
      active.add(u);
      return u;
    };
    URL.revokeObjectURL = (url) => {
      active.delete(url);
      revoke(url);
    };
  });
  const openAndClose = async () => {
    await open.click();
    const viewer = page.getByRole("dialog", { name: "Media viewer" });
    await expect(viewer.locator("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => (window as Window & { phase4Active?: Set<string> }).phase4Active?.size))
      .toBe(0);
  };
  await openAndClose();
  await openAndClose();
  await openAndClose();
  await openAndClose();
});

test("open review from a message at 320 px, restore the original, and keep the caption", async ({ page }) => {
  await openApp(page);
  await page.setViewportSize({ width: 320, height: 720 });
  const name = "IMG-20240512-WA0099.jpg";
  const zip = new JSZip().file(
    "_chat.txt",
    "14/07/2025, 13:05 - Ana: " + name + " (file attached)\nAn unchanged caption\n14/07/2025, 13:06 - Rosa: OK",
  );
  const bytes = await sharp({ create: { width: 640, height: 320, channels: 3, background: "#48a580" } })
    .jpeg()
    .toBuffer();
  zip.file("a/" + name, bytes).file("b/" + name, bytes);
  await page
    .getByTestId("file-input")
    .setInputFiles({
      name: "tiny.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
  const controls = page.getByRole("group", { name: "Conversation controls" });
  await expect(controls).toBeVisible();
  const chatBottom = await page.locator(".wallpaper").evaluate((node) => node.getBoundingClientRect().bottom);
  expect(await controls.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThanOrEqual(chatBottom - 1);
  expect(await controls.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "Compare files" }).click();
  const card = page.getByRole("article").filter({ hasText: "An unchanged caption" });
  await expect(card.locator("img")).toHaveCount(2);
  expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  const photo = card.locator("img").first();
  await expect(photo).toHaveJSProperty("naturalWidth", 360);
  await card.getByRole("button", { name: "Link a/" + name, exact: true }).click();
  await expect(card.getByRole("button", { name: "Undo link" })).toBeVisible();
  await card.getByRole("button", { name: "View message" }).click();
  await expect(page.getByText(/Linked by you · IMG-/)).toBeVisible();
  await expect(page.getByText("An unchanged caption", { exact: true })).toBeVisible();
  const image = page.locator('img[alt*="WA0099.jpg"]');
  await expect(image).toHaveJSProperty("naturalWidth", 640);
});

test("voice playback is detached on close and a failed video keeps its original download", async ({ page }) => {
  await openApp(page);
  // 8-bit mono PCM gives each browser a real decodable audio track.
  const wav = Buffer.alloc(44 + 8000 * 4, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 44; i < wav.length; i++) wav[i] = 128 + Math.round(30 * Math.sin(i / 8));
  const badVideo = Buffer.from(fakeMp4(1024));
  const zip = new JSZip().file(
    "_chat.txt",
    "14/07/2025, 13:05 - Ana: PTT-01.wav (file attached)\n14/07/2025, 13:06 - Rosa: VID-02.mp4 (file attached)\n14/07/2025, 13:07 - Rosa: VID-03.mp4 (file attached)",
  );
  zip.file("PTT-01.wav", wav).file("VID-02.mp4", badVideo).file("VID-03.mp4", badVideo);
  await page
    .getByTestId("file-input")
    .setInputFiles({
      name: "listen.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
  // Observe the real node even if the test host has no sound device and
  // rejects playback immediately after decoding the audio metadata.
  const audio = await page.evaluateHandle(() => {
    const state: { element?: HTMLAudioElement } = {};
    document.addEventListener(
      "loadedmetadata",
      (event) => {
        if (event.target instanceof HTMLAudioElement && event.target.closest('[role="dialog"]')) {
          state.element = event.target;
          // Exercise real metadata and controls without relying on an audio output device.
          state.element.autoplay = false;
          state.element.pause();
        }
      },
      true,
    );
    return state;
  });
  const clip = page.locator('[data-record="1"]');
  const inline = clip.locator("audio");
  await expect(inline).toHaveJSProperty("paused", true);
  await expect(clip.locator(".clip-time")).toHaveText("0:04");
  await clip.getByRole("slider", { name: "Seek voice note" }).fill("1.25");
  await expect.poll(() => inline.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeCloseTo(1.25, 1);
  await clip.getByRole("slider").press("Home");
  const cycle = async (speed: number) => {
    await clip.getByRole("button", { name: /Playback speed/ }).click();
    await expect(inline).toHaveJSProperty("playbackRate", speed);
  };
  await cycle(1.5);
  await cycle(2);
  await cycle(1);
  if (test.info().project.name.includes("chrome")) {
    await expect(clip.getByRole("img", { name: "Decoded audio waveform" })).toBeVisible();
    await clip.getByRole("button", { name: "Play voice note" }).click();
    await expect(inline).toHaveJSProperty("paused", false);
    await clip.getByRole("button", { name: "Pause voice note" }).click();
    await expect(inline).toHaveJSProperty("paused", true);
  }
  await clip.getByRole("button", { name: "Open voice note in viewer" }).click();
  const viewer = page.getByRole("dialog", { name: "Media viewer" });
  await expect.poll(() => audio.evaluate((s) => !!s.element)).toBe(true);
  const player = viewer.locator("audio");
  await player.evaluate((node: HTMLAudioElement) => {
    node.pause();
    node.currentTime = 1;
  });
  await expect.poll(() => player.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeCloseTo(1, 1);
  for (const speed of [1.5, 2, 1]) {
    await viewer.getByRole("button", { name: speed + "×", exact: true }).click();
    await expect(player).toHaveJSProperty("playbackRate", speed);
  }
  if (test.info().project.name.includes("chrome"))
    await expect(viewer.getByRole("img", { name: "Decoded audio waveform" })).toBeVisible();
  await viewer.getByRole("button", { name: "Close viewer" }).click();
  await expect(viewer).toHaveCount(0);
  expect(await audio.evaluate(({ element }) => element?.paused && !element.hasAttribute("src"))).toBe(true);
  const broken = page.locator('[data-record="2"]');
  await expect(broken.getByText(/This browser could not decode the file/)).toBeVisible();
  await expect(broken.getByRole("button", { name: "Download original" })).toBeVisible();
  await page.locator('[data-record="3"]').getByRole("button", { name: "File details" }).click();
  await expect(viewer.getByText(/Preview unavailable/)).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    viewer.getByRole("button", { name: "Download original" }).click(),
  ]);
  expect(await readFile(await download.path())).toEqual(badVideo);
  await viewer.getByRole("button", { name: "Close viewer" }).click();
  await page.getByRole("button", { name: "Open media gallery" }).click();
  await expect(page.getByText("3 linked · 0 unresolved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open VID-03.mp4" })).toContainText("No preview");
});
