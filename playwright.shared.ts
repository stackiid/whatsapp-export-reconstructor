import release from "./release.json" with { type: "json" };
import { defineConfig, devices } from "@playwright/test";

const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const chromiumOptions = chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {};

export function browserConfig(subpath: boolean) {
  const base = subpath ? (process.env.VITE_TEST_BASE_PATH ?? new URL(release.url).pathname) : "/";
  if (subpath && !/^\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/$/.test(base)) {
    throw new Error("VITE_TEST_BASE_PATH must be a project path such as /my-repository/.");
  }
  const port = subpath ? 4174 : 4173;
  const out = subpath ? "dist-subpath" : "dist";
  const baseURL = `http://127.0.0.1:${port}${base}`;
  const desktop = { ...devices["Desktop Chrome"], ...chromiumOptions };
  return defineConfig({
    testDir: "./tests/e2e",
    outputDir: subpath ? "test-results/subpath" : "test-results/root",
    fullyParallel: false,
    retries: 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [["list"]],
    use: { baseURL, trace: "retain-on-failure", permissions: [], locale: "en-GB" },
    webServer: {
      command: [
        `npm run build -- --outDir ${out}`,
        `node scripts/verify-dist.mjs ${out} --base=${base}`,
        `npm run preview -- --host 127.0.0.1 --strictPort --outDir ${out} --port ${port}`,
      ].join(" && "),
      env: {
        VITE_BASE_PATH: base,
        SITE_URL: subpath && base === new URL(release.url).pathname ? release.url : "",
        PROJECT_REPOSITORY: subpath && base === new URL(release.url).pathname ? release.repository : "",
      },
      url: baseURL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    projects: subpath
      ? [{ name: "desktop-chrome-subpath", use: desktop }]
      : [
          { name: "mobile-chrome", use: { ...devices["Pixel 7"], ...chromiumOptions } },
          { name: "mobile-safari", use: { ...devices["iPhone 13"] } },
          { name: "desktop-chrome", use: desktop },
          { name: "desktop-firefox", use: { ...devices["Desktop Firefox"] } },
          { name: "desktop-webkit", use: { ...devices["Desktop Safari"] } },
        ],
  });
}
