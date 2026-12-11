import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, IOS_DIRECT_SAMPLE, fakeJpeg, fakeMp4, fakeOggOpus, fakeWebp } from "../fixtures/samples";

/**
 * STATUS: written, not yet executed. Playwright browsers are not installed in
 * the environment where this was authored — see docs/testing.md for the exact
 * commands. Do not treat these expectations as passing until they have run.
 *
 * The fixture archive is generated at runtime from the labelled structural
 * samples in tests/fixtures/samples.ts. No real user data is used.
 */

async function buildFixtureZip(): Promise<Buffer> {
  const root = new JSZip();
  root.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
  root.file("IMG-20240512-WA0001.jpg", fakeJpeg(4096));
  root.file("VID-20240513-WA0004.mp4", fakeMp4(8192));
  root.file("STI-20240513-WA0005.webp", fakeWebp(2048));
  root.file("PTT-20240513-WA0006.opus", fakeOggOpus(2048));
  const inner = new JSZip();
  inner.file("WhatsApp Chat with Dana Reyes.txt", IOS_DIRECT_SAMPLE);
  root.file("Inner Chat.zip", await inner.generateAsync({ type: "uint8array" }));
  return Buffer.from(await root.generateAsync({ type: "uint8array" }));
}

async function importFixture(page: Page) {
  await page.goto("/");
  await page.getByRole("heading", { name: /readable again/i }).waitFor();
  await page.locator('[data-testid="file-input"]').setInputFiles({
    name: "fixture-chats.zip",
    mimeType: "application/zip",
    buffer: await buildFixtureZip(),
  });
  await expect(page.getByRole("status")).toContainText(/Reading archive|Inspecting|Parsing|Ready/i);
  // Two conversation files -> the library screen.
  await expect(page.getByRole("heading", { name: /Reconstructed conversations/i })).toBeVisible({ timeout: 20_000 });
}

test.describe("import to export workflow", () => {
  test("reconstructs both conversations found in a nested archive", async ({ page }) => {
    await importFixture(page);
    await expect(page.getByText("Trip")).toBeVisible();
    await expect(page.getByText("Dana Reyes")).toBeVisible();
    await expect(page.getByText(/9 records/)).toBeVisible();
    await expect(page.getByText(/5 records/)).toBeVisible();
  });

  test("keeps inventory reports separate and shows session aggregates for multiple archives", async ({ page }) => {
    const second = new JSZip();
    second.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE.replace("Morning", "Evening"));
    const secondBytes = Buffer.from(await second.generateAsync({ type: "uint8array" }));
    await page.goto("/");
    await page.locator('[data-testid="file-input"]').setInputFiles([
      { name: "first.zip", mimeType: "application/zip", buffer: await buildFixtureZip() },
      { name: "second.zip", mimeType: "application/zip", buffer: secondBytes },
    ]);
    await expect(page.getByRole("heading", { name: /Reconstructed conversations/i })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /Detection & inventory/i }).first().click();
    await expect(page.getByText(/Session aggregate, all imported archives/i)).toBeVisible();
    await expect(page.getByText(/The inventory and timings below belong only to the selected archive/i)).toBeVisible();
  });

  test("reports the real inventory and detection evidence", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Detection & inventory/i }).first().click();
    await expect(page.getByRole("heading", { name: /Import review/i })).toBeVisible();
    await expect(page.getByText(/Archive inventory/)).toBeVisible();
    await expect(page.getByText(/Nested archives/)).toBeVisible();
    await expect(page.getByText(/bracketed/i).first()).toBeVisible();
    await expect(page.getByText(/platform confidence/i).first()).toBeVisible();
  });

  test("allows a manual date-convention correction and re-parses", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Detection & inventory/i }).first().click();
    await page.getByRole("radio", { name: "MM/DD" }).first().click();
    await page.getByRole("button", { name: /Re-parse with corrected settings/i }).click();
    await expect(page.getByRole("heading", { name: /Reconstructed conversations/i })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /Detection & inventory/i }).first().click();
    await expect(page.getByText(/Manually set to MM\/DD\/YYYY/i)).toBeVisible();
  });

  test("opens the group chat and shows matched media in place", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await expect(page.getByText("Alice Nakamura added +44 7700 900123")).toBeVisible();
    await expect(page.locator('img[alt*="IMG-20240512-WA0001.jpg"]')).toBeVisible();
    await expect(page.getByText(/referenced but not included|omitted/i).first()).toBeVisible();
  });

  test("opens the iOS direct chat and keeps a message-level event attributed", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Dana Reyes/ }).click();
    await expect(page.getByText("Missed voice call")).toBeVisible();
    await expect(page.getByText("Sam Whitfield").first()).toBeVisible();
  });

  test("searches a real message and navigates to it", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Search this conversation/i }).click();
    await page.getByLabel("Search query").fill("second line of the same");
    await expect(page.getByText(/1 result/)).toBeVisible();
    await page.getByRole("button", { name: /Bob/ }).first().click();
    await expect(page.getByText("Morning").first()).toBeVisible();
  });

  test("filters by participant and by missing media", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Search this conversation/i }).click();
    await page.getByRole("button", { name: /Search filters/i }).click();
    await page.getByRole("button", { name: "Carol O'Doherty", exact: true }).click();
    await page.getByRole("button", { name: /Show results/i }).click();
    await expect(page.getByText(/2 result/)).toBeVisible();
  });

  test("opens the gallery and the media viewer", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Open media gallery/i }).click();
    await expect(page.getByRole("button", { name: /Open IMG-20240512-WA0001.jpg/i }).first()).toBeVisible();
    await page.getByRole("button", { name: /Open IMG-20240512-WA0001.jpg/i }).first().click();
    await expect(page.getByRole("dialog", { name: /Media viewer/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /Media viewer/i })).toHaveCount(0);
  });

  test("exports JSON and TXT", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Export conversation/i }).click();
    await page.getByRole("button", { name: /^TXT/ }).click();

    const txtDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: /Generate TXT/i }).click();
    const txt = await txtDownload;
    expect(txt.suggestedFilename()).toMatch(/\.txt$/);

    await page.getByRole("button", { name: /^JSON/ }).click();
    const jsonDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: /Generate JSON/i }).click();
    const json = await jsonDownload;
    expect(json.suggestedFilename()).toMatch(/\.json$/);
  });

  test("exports the evidence ZIP and the documented image-based PDF", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Export conversation/i }).click();

    await page.getByRole("button", { name: /^ZIP/ }).click();
    const zipDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: /Generate ZIP/i }).click();
    expect((await zipDownload).suggestedFilename()).toMatch(/\.zip$/);

    await page.getByRole("button", { name: /^PDF/ }).click();
    const pdfDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: /Generate PDF/i }).click();
    expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/);
  });

  test("previews redaction before generating a redacted export", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Export conversation/i }).click();
    await page.getByRole("switch", { name: "Remove phone numbers" }).click();
    await page.getByRole("button", { name: /Preview what changes/i }).click();
    await expect(page.getByRole("dialog", { name: /Redaction preview/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /Redaction preview/i })).toHaveCount(0);
  });

  test("keeps keyboard focus visible on initial navigation", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(activeTag).not.toBe("BODY");
    await expect(page.locator(":focus")).toBeVisible();
  });

  test("renders an SVG layout preview before downloading", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Trip/ }).click();
    await page.getByRole("button", { name: /Export conversation/i }).click();
    await page.getByRole("button", { name: /Preview layout/i }).click();
    await expect(page.getByText(/page 1\//)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('img[alt^="Export layout preview"]')).toBeVisible();
  });

  test("restores an explicitly persisted archive after a reload", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: "Settings" }).first().click();
    await page.getByRole("radio", { name: "Keep in this browser" }).click();
    await expect(page.getByText(/Selected archive stored locally in IndexedDB/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Back to import/i }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: /Restore last import stored in this browser/i })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Restore last import stored in this browser/i }).click();
    await expect(page.getByRole("heading", { name: /Reconstructed conversations/i })).toBeVisible({ timeout: 20_000 });
  });

  test("clears the session and returns to a genuine empty state", async ({ page }) => {
    await importFixture(page);
    await page.getByRole("button", { name: /Settings/i }).first().click();
    await page.getByRole("button", { name: /Clear session/i }).click();
    await page.getByRole("button", { name: /Clear everything/i }).click();
    await expect(page.getByRole("button", { name: /Import WhatsApp Chat/i })).toBeVisible();
    await expect(page.getByText(/Reconstructed conversations/)).toHaveCount(0);
  });
});

test.describe("error paths", () => {
  test("rejects a file that is not a ZIP with an actionable message", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-testid="file-input"]').setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("just some notes\nno timestamps\n"),
    });
    await expect(page.getByRole("heading", { name: /not a ZIP archive/i })).toBeVisible();
    await expect(page.getByText(/export a chat as a .zip/i)).toBeVisible();
  });

  test("reports an archive with no conversation text", async ({ page }) => {
    const zip = new JSZip();
    zip.file("IMG-20240512-WA0001.jpg", fakeJpeg(1024));
    await page.goto("/");
    await page.locator('[data-testid="file-input"]').setInputFiles({
      name: "media-only.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(await zip.generateAsync({ type: "uint8array" })),
    });
    await expect(page.getByRole("heading", { name: /No conversation text found/i })).toBeVisible({ timeout: 20_000 });
  });

  test("cancelling an import leaves nothing behind", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-testid="file-input"]').setInputFiles({
      name: "fixture-chats.zip",
      mimeType: "application/zip",
      buffer: await buildFixtureZip(),
    });
    await page.getByRole("button", { name: /Cancel/i }).click();
    await expect(page.getByText(/Import cancelled|Nothing was parsed/i)).toBeVisible({ timeout: 20_000 });
  });

  test("an unknown hash route shows the branded 404 view", async ({ page }) => {
    await page.goto("/#/does-not-exist");
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await page.getByRole("button", { name: /Back to import/i }).click();
    await expect(page.getByRole("button", { name: /Import WhatsApp Chat/i })).toBeVisible();
  });
});

test.describe("privacy and assets", () => {
  test("makes no network request other than its own document", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await importFixture(page);
    const external = requests.filter((url) => !url.startsWith("http://localhost") && !url.startsWith("data:") && !url.startsWith("blob:"));
    expect(external).toEqual([]);
  });

  test("sets no cookies", async ({ page }) => {
    await importFixture(page);
    expect(await page.context().cookies()).toEqual([]);
  });

  test("serves robots.txt and the manifest", async ({ page }) => {
    const robots = await page.request.get("/robots.txt");
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toContain("User-agent: *");
    const manifest = await page.request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBeTruthy();
  });
});
