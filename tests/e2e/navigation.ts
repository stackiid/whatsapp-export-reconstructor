import { expect, test, type Page } from "@playwright/test";

/** Reject redirects out of the configured project, even if the host serves the same SPA there. */
export async function openApp(page: Page, hash = "") {
  const base = test.info().project.use.baseURL!;
  const response = await page.goto(`./${hash}`);
  expect([200, 304]).toContain(response?.status());
  await expect(page).toHaveURL((url) => url.origin + url.pathname === base && (!hash || url.hash === hash));
}
