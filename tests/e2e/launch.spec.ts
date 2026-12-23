import { expect, test } from "@playwright/test";
import { openApp } from "./navigation";

test("the masthead stays at the viewport edge through the footer and the title follows navigation", async ({
  page,
}) => {
  await openApp(page);
  await expect(page).toHaveTitle("Read WhatsApp exports | Chat Reconstructor");
  async function checkPinnedHeader(width: number) {
    await page.setViewportSize({ width, height: 720 });
    const main = page.locator("main").first();
    await main.evaluate((m) => (m.scrollTop = m.scrollHeight));
    await expect(page.locator(".foot-bottom")).toBeInViewport();
    await expect
      .poll(() => page.locator(".home-header").evaluate((el) => Math.round(el.getBoundingClientRect().top)))
      .toBe(0);
    expect(await main.evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(1);
  }
  await checkPinnedHeader(360);
  await checkPinnedHeader(1280);
  await page.locator(".home-foot").getByRole("button", { name: "Privacy", exact: true }).click();
  await expect(page).toHaveTitle("Privacy policy | Chat Reconstructor");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /privacy|storage/);
  await page.goBack();
  await expect(page).toHaveTitle("Read WhatsApp exports | Chat Reconstructor");
  await page.locator(".home-foot").getByRole("button", { name: "Permissions", exact: true }).click();
  await expect(page).toHaveTitle("Permissions | Chat Reconstructor");
  await page.getByText("Read the MIT License").click();
  await expect(page.locator("pre")).toContainText("Permission is hereby granted");
  await page.getByRole("button", { name: "Request permission" }).click();
  await expect(page.getByRole("combobox")).toContainText("Permission request");
  await expect(page.locator(".contact-intro a[href^='mailto:']")).toHaveAttribute(
    "href",
    "mailto:iubaidahmad303@gmail.com",
  );
  await expect(page.locator(".contact-intro a[target]")).toHaveAttribute(
    "href",
    "https://stackiid.github.io/portfolio/",
  );
});

test("contact requires valid input, filters spam, keeps failed drafts and sends only the typed fields", async ({
  page,
}) => {
  const posts: string[] = [];
  const endpoint = new URL("https://formspree.io/f/mbgypkrb");
  await page.route(endpoint.origin + "/**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      expect(req.headers().referer).toBeUndefined();
      expect(req.url()).toBe(endpoint.href);
      posts.push(req.postData() ?? "");
    }
    await route.fulfill({
      status: posts.length === 1 ? 503 : 200,
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { ok: posts.length !== 1 },
    });
  });
  await openApp(page, "#/contact");
  await expect(page).toHaveTitle("Contact | Chat Reconstructor");
  await expect(page.locator("body")).not.toContainText(new RegExp(endpoint.hostname.split(".")[0], "i"));
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: "Complaint" }).click();
  const submit = page.getByRole("button", { name: "Send message" });
  await submit.click();
  expect(posts.length).toBe(0);
  await page.getByLabel("Your name").fill("Taylor");
  await page.getByLabel("Email address").fill("test@example.com");
  const message = page.getByLabel("Message", { exact: true });
  await message.fill("Made up contact request.");
  await page.locator('[name="_gotcha"]').evaluate((el: HTMLInputElement) => (el.value = "trap"));
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("website field empty");
  expect(posts.length).toBe(0);
  await page.locator('[name="_gotcha"]').evaluate((el: HTMLInputElement) => (el.value = ""));
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("confirm delivery");
  await expect(message).toHaveValue("Made up contact request.");
  await submit.click();
  await expect(page.getByRole("heading", { name: "Message sent" })).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(Object.fromEntries(new URLSearchParams(posts[1]))).toEqual({
    email: "test@example.com",
    name: "Taylor",
    topic: "Complaint",
    message: "Made up contact request.",
    _subject: "Chat Reconstructor | Complaint",
    _gotcha: "",
  });
});

test("site counts need permission, are limited to a page load and support withdrawal", async ({
  page,
  baseURL,
}) => {
  const target = "https://reader.invalid/";
  const html = await (await page.request.get(baseURL!)).text();
  const counts: string[] = [];
  await page.route(target + "**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (path === "/visit.txt") {
      expect(req.headers()["x-site-count"]).toBe("1");
      expect(req.headers().referer).toBeUndefined();
      expect(req.headers().cookie).toBeUndefined();
      counts.push(path);
    }
    return route.fulfill({ status: 204 });
  });
  await page.goto(target);
  const choices = page.getByRole("complementary", { name: "Cookie preferences" });
  await choices.getByText("Decline", { exact: true }).click();
  await page.reload();
  await expect(page.locator(".home-header")).toBeVisible();
  await expect(choices).toHaveCount(0);
  expect(counts).toHaveLength(0);
  const settings = page.getByRole("button", { name: "Cookie settings" });
  await settings.click();
  await choices.getByText("Change choice").click();
  await choices.getByText("Allow", { exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect.poll(() => counts.length).toBe(1);
  await settings.click();
  await choices.getByText("Change choice").click();
  await choices.getByText("Decline", { exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.reload();
  await expect(page.locator(".home-header")).toBeVisible();
  expect(counts).toHaveLength(1);
  expect(await page.context().cookies()).toEqual([]);
});
