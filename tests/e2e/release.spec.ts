import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openApp } from "./navigation";
import release from "../../release.json" with { type: "json" };
import pkg from "../../package.json" with { type: "json" };

test("public identity, support, privacy and license downloads stay at the configured project", async ({
  page,
  baseURL,
}) => {
  const configured = new URL(baseURL!).pathname === new URL(release.url).pathname;
  await openApp(page, "#/about");
  await expect(page.getByText("Version " + pkg.version, { exact: false })).toBeVisible();
  await expect(page.getByText(/Copyright © 2026 WhatsApp Export Reconstructor contributors/)).toBeVisible();
  const issue = page.getByRole("link", { name: "Open GitHub Issues" });
  if (configured) {
    await expect(issue).toHaveAttribute("href", "https://github.com/" + release.repository + "/issues");
    await expect(issue).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", release.url);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      release.url + "social-preview.png",
    );
  } else {
    await expect(page.locator("link[rel=canonical]")).toHaveCount(0);
    await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex,nofollow");
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Third-party notices" }).click(),
  ]);
  expect(await readFile(await download.path())).toEqual(await readFile("public/THIRD_PARTY_NOTICES.txt"));
  await page.goto("./#/privacy");
  await expect(page).toHaveURL(baseURL + "#/privacy");
  await expect(page.getByRole("heading", { name: "Privacy policy", exact: true })).toBeVisible();
  await page.goto("./#/terms");
  await expect(page).toHaveURL(baseURL + "#/terms");
  await expect(page.getByRole("heading", { name: "Terms & conditions", exact: true })).toBeVisible();
});

test("a nested missing URL serves the static 404 and returns to the correct import screen", async ({
  page,
  baseURL,
}) => {
  const response = await page.request.get("./404.html");
  expect(response.ok()).toBe(true);
  // Simulate the Pages missing-path response with the exact built 404 file.
  const missing = baseURL + "unknown/deep-link";
  await page.route(missing, (route) => route.fulfill({ response, status: 404 }));
  expect((await page.goto(missing))?.status()).toBe(404);
  const link = page.getByRole("link", { name: "Open the import screen" });
  expect(await link.evaluate((el) => (el as HTMLAnchorElement).href)).toEqual(baseURL + "#/");
  await link.click();
  await expect(page.getByTestId("file-input")).toBeAttached();
  expect(new URL(page.url()).pathname).toEqual(new URL(baseURL!).pathname);
});
