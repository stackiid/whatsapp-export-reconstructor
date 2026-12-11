import { defineConfig, devices } from "@playwright/test";

/**
 * Serves a build made with a GitHub-Pages-style base path and runs the same specs against it.
 * STATUS: written, not executed in the authoring environment.
 *
 *   npm run test:e2e:subpath
 */
const BASE = process.env.VITE_TEST_BASE_PATH ?? "/export-reconstructor/";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: `http://localhost:4174${BASE}`, trace: "retain-on-failure", permissions: [], locale: "en-GB" },
  webServer: {
    command: `npx vite build --base=${BASE} --outDir dist-subpath && node scripts/verify-dist.mjs dist-subpath --base=${BASE} && npx vite preview --base=${BASE} --outDir dist-subpath --port 4174`,
    url: `http://localhost:4174${BASE}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
  projects: [{ name: "desktop-chrome-subpath", use: { ...devices["Desktop Chrome"] } }],
});
