import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import sharp from "sharp";
import { cancelWhenVisible, openApp } from "./navigation";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const file = (name: string, body: string) => ({
  name: name + " _chat.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(body),
});
const row = (i: number) => "13/05/2024, 09:17 - Noreen: Station card " + i;
const lines = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1)).join("\n");
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const download = async (page: Page, name: string) => {
  const ready = page.waitForEvent("download", { timeout: 20000 });
  await button(page, name).click();
  const d = await ready;
  return { name: d.suggestedFilename(), data: await readFile(await d.path()) };
};
const secrets = /Noreen|Tabinda|1234567|hidden@example|OfficePrivate|cobalt bridge|SaffronReport|PrivatePhrase/i;
async function verifyBundle(data: Buffer, manifestPath: string, redacted = false) {
  const zip = await JSZip.loadAsync(data, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file(manifestPath)!.async("string"));
  const files = Object.values(zip.files).filter((f) => !f.dir);
  expect(manifest.files.map((f: { path: string }) => f.path).sort()).toEqual(
    files
      .map((f) => f.name)
      .filter((name) => name !== manifestPath)
      .sort(),
  );
  for (const entry of files) {
    const bytes = await entry.async("nodebuffer");
    if (redacted) expect(entry.name + "\n" + bytes.toString()).not.toMatch(secrets);
    if (entry.name !== manifestPath) {
      const record = manifest.files.find((f: { path: string }) => f.path === entry.name);
      expect(record.sha256).toBe(hash(bytes));
      expect(record.sizeBytes).toBe(bytes.length);
    }
  }
  return { zip, manifest };
}
test("preview past record 400, last SVG page, selection changes and download agree", async ({ page }) => {
  await openApp(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page
    .getByTestId("file-input")
    .setInputFiles(file("Long", lines(451) + "\n15/06/2024, 10:17 - Noreen: June end marker"));
  await button(page, "Export conversation").click();
  await button(page, "Preview selected records").click();
  await button(page, "Last preview page").click();
  await expect(page.locator("[data-preview-record]")).toHaveCount(2);
  await expect(page.locator('[data-preview-record="452"]')).toContainText("June end marker");
  await button(page, "Preview layout").click();
  await button(page, "Last layout page").click();
  const preview = page.locator('img[alt^="Export layout preview"]');
  await expect(preview).toBeVisible();
  const out = await download(page, "Generate SVG");
  const { zip, manifest } = await verifyBundle(out.data, "manifest.json");
  const last = await zip.file(manifest.files.at(-1).path)!.async("string");
  expect(last).toContain("June end marker");
  const rendered = await preview.evaluate(async (element) => (await fetch((element as HTMLImageElement).src)).text());
  expect(rendered).toBe(last);
  await button(page, "By month").click();
  await page.getByRole("combobox", { name: "Month to download" }).click();
  await page.getByRole("option", { name: /2024-06/ }).click();
  await expect(preview).toHaveCount(0);
  await page.getByRole("button", { name: /^JSON/ }).click();
  const month = await download(page, "Generate JSON");
  expect(month.name).toContain("2024-06");
  expect(JSON.parse(month.data.toString()).messages).toMatchObject([
    { body: "June end marker", rawTimestamp: "15/06/2024, 10:17", sequence: 451 },
  ]);
  const report = await download(page, "Download file report");
  expect(JSON.parse(report.data.toString()).output.sha256).toBe(hash(month.data));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("redacted share removes names, files, phrases and marked text from actual downloads", async ({ page }) => {
  await openApp(page);
  const input = [
    row(1) + " privatePhrase",
    "13/05/2024, 10:10 - Tabinda: Send Cobalt Bridge to hidden@example.org or +92 300 1234567",
    "13/05/2024, 10:11 - Noreen: SaffronReport.pdf (file attached)",
    "13/05/2024, 10:12 - Noreen: Café سفر",
  ].join("\n");
  await page.getByTestId("file-input").setInputFiles(file("OfficePrivate", input));
  await page.getByRole("button", { name: "Message actions", exact: true }).first().click();
  await button(page, "Remove text in redacted exports").click();
  await page.keyboard.press("Escape");
  await button(page, "Export conversation").click();
  await button(page, "Share a redacted copy").click();
  await expect(page.getByRole("switch", { name: "Include media", exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.getByLabel("Custom phrases to remove").fill("cobalt bridge");
  await button(page, "Preview what changes").click();
  const dialog = page.getByRole("dialog", { name: "Redaction preview" });
  await expect(dialog).toContainText("privatePhrase");
  await expect(dialog).toContainText("[text removed by redaction]");
  await expect(dialog).toContainText("[phrase removed]");
  await page.keyboard.press("Escape");
  for (const kind of ["HTML", "JSON", "TXT", "CSV", "ZIP", "Documentation"]) {
    await page.getByRole("button", { name: new RegExp("^" + kind) }).click();
    const output = await download(page, "Generate " + kind.toUpperCase());
    expect(output.name).not.toMatch(secrets);
    if (kind === "ZIP" || kind === "Documentation") {
      const { manifest } = await verifyBundle(
        output.data,
        kind === "ZIP" ? "manifest.json" : "processing-manifest.json",
        true,
      );
      expect(manifest.media).toHaveLength(0);
      if (kind === "Documentation") expect(manifest.sourceArchive.sha256).toBeNull();
      expect(manifest.omittedCount).toBe(1);
    } else {
      const text = output.data.toString();
      expect(text).not.toMatch(secrets);
      expect(text).toContain("Café سفر");
      if (kind === "HTML") {
        const reader = await page.context().newPage();
        await reader.setContent(text);
        await expect(reader.locator(".row")).toHaveCount(4);
        await expect(reader.locator(".body").last()).toHaveText("Café سفر");
        await reader.close();
      }
    }
  }
  await button(page, "Back to conversation").click();
  await expect(page.locator('[data-record="1"]')).toContainText("privatePhrase");
});

test("a protected title blocks download and cancellation leaves the conversation usable", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles(file("Block", lines(1201)));
  await button(page, "Export conversation").click();
  await button(page, "Share a redacted copy").click();
  await page.getByLabel("Custom title").fill("Noreen");
  const names: string[] = [];
  page.on("download", (d) => names.push(d.suggestedFilename()));
  await button(page, "Generate HTML").click();
  await expect(page.getByText(/Privacy check blocked/)).toBeVisible();
  await page.getByLabel("Custom title").fill("Station notes");
  await cancelWhenVisible(page, "Cancel");
  await button(page, "Generate HTML").click();
  await expect(page.getByText(/Export cancelled/)).toBeVisible();
  expect(names).toEqual([]);
  await button(page, "Back to conversation").click();
  await expect(page.locator('[data-record="1201"]')).toContainText("Station card 1201");
});

test("two chats keep separate transcripts, source numbers and hashes for all search hits", async ({ page }) => {
  await openApp(page);
  await page
    .getByTestId("file-input")
    .setInputFiles([file("East", lines(600)), file("West", lines(601) + "\n14/06/2024, 08:23 - Noreen: Other")]);
  await button(page, "Search all conversations").click();
  await page.getByLabel("Search query").fill("Station card");
  await button(page, "Select all (1,201)").click();
  await button(page, "Export selected · East (600)").click();
  await page.getByRole("checkbox", { name: /West/ }).check();
  await button(page, "All search results").click();
  await expect(page.locator("[data-export-review]")).toContainText("1,201 records");
  const { zip, manifest } = await verifyBundle((await download(page, "Generate ZIP")).data, "manifest.json");
  expect(manifest.chats.map((c: { records: number }) => c.records)).toEqual([600, 601]);
  for (const i of [1, 2]) {
    const transcript = JSON.parse(await zip.file("chat-00" + i + "/conversation.json")!.async("string"));
    expect(transcript.messages.map((m: { sequence: number }) => m.sequence)).toEqual(
      Array.from({ length: 599 + i }, (_, j) => j),
    );
    expect(transcript.messages.at(-1).body).toBe("Station card " + (599 + i));
  }
});

test("original media bytes map to records and policy exclusions are counted before saving", async ({ page }) => {
  await openApp(page);
  const jpg = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#147866" } })
    .jpeg()
    .toBuffer();
  const z = new JSZip();
  z.file(
    "Pictures _chat.txt",
    "13/05/2024, 09:19 - Noreen: IMG-20240513-WA0001.jpg (file attached)\n13/05/2024, 09:21 - Noreen: missing.pdf (file attached)",
  );
  z.file("IMG-20240513-WA0001.jpg", jpg);
  await page.getByTestId("file-input").setInputFiles({
    name: "Photo.zip",
    mimeType: "application/zip",
    buffer: await z.generateAsync({ type: "nodebuffer" }),
  });
  await button(page, "Export conversation").click();
  await page.getByRole("button", { name: /^ZIP/ }).click();
  await button(page, "Review omissions (1)").click();
  await expect(page.locator("[data-export-review]")).toContainText("missing.pdf");
  const { zip, manifest } = await verifyBundle((await download(page, "Generate ZIP")).data, "manifest.json");
  expect(manifest.references[0].record).toBe(1);
  expect(await zip.file(manifest.references[0].path)!.async("nodebuffer")).toEqual(jpg);
  expect(manifest.references[1].path).toBeNull();
  expect(manifest.omittedCount).toBe(1);
  await page.getByRole("button", { name: /^HTML/ }).click();
  const html = (await download(page, "Generate HTML")).data.toString();
  expect(html).toContain(jpg.toString("base64"));
  expect(html).not.toMatch(/rel="canonical"|name="project-repository"|property="og:url"/);
});

test("marked messages and printable Unicode text share the very same selection", async ({ page }) => {
  await openApp(page);
  await page
    .getByTestId("file-input")
    .setInputFiles(file("Print", row(1) + " یہ ایک اردو پیغام ہے مرحبا 👋\n" + row(2)));
  await page.getByRole("button", { name: "Message actions", exact: true }).first().click();
  await button(page, "Bookmark").click();
  await page.keyboard.press("Escape");
  await button(page, "Export conversation").click();
  await page.getByRole("region", {name: "Export panel"}).getByRole("button", {name: "Marked", exact: true}).click();
  await page.getByRole("button", { name: /^Print \/ Save/ }).click();
  await button(page, "Prepare print preview").click();
  const printed = page.locator(".print-only");
  await expect(printed.locator("article")).toHaveCount(1);
  await expect(printed).toContainText("یہ ایک اردو پیغام ہے مرحبا 👋");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#root")).toBeHidden();
  await expect(printed).toBeVisible();
  await expect(printed).not.toContainText("Station card 2");
});
