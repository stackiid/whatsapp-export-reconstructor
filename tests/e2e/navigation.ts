import { expect, test, type Page } from "@playwright/test";

/** Reject redirects out of the configured project, even if the host serves the same SPA there. */
export async function openApp(page: Page, hash = "") {
  const base = test.info().project.use.baseURL!;
  const response = await page.goto(`./${hash}`);
  expect([200, 304]).toContain(response?.status());
  await expect(page).toHaveURL((url) => url.origin + url.pathname === base && (!hash || url.hash === hash));
}

/** Register before starting short jobs. A second automation round trip can outlast
 * the entire operation on busy runners. Only click an enabled, rendered control. */
export async function cancelWhenVisible(page: Page, label: "Cancel" | "Cancel search") {
  await page.evaluate((name) => {
    const watcher = new MutationObserver(() => {
      const cancel = Array.from(document.querySelectorAll("button")).find(
        (el) => el.textContent?.trim() === name && !el.disabled && el.getClientRects().length > 0,
      );
      if (!cancel) return;
      watcher.disconnect();
      cancel.click();
    });
    watcher.observe(document.body, { subtree: true, childList: true });
  }, label);
}
