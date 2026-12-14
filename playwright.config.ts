import { defineConfig } from "@playwright/test";

// CI runs on a shared, software-rendered machine. A slice of this suite asserts
// animation sampling, latency budgets and frame-dependent timing, and on a
// loaded runner a few of those lose the lottery on any given run - a different
// few each time. Retrying there separates a real regression (fails every
// attempt) from a load flake (passes on the next one). Playwright reports a
// test that needed a retry as "flaky" rather than passing it silently, so the
// weaker evidence stays visible. Locally there are no retries: a failure on a
// machine with a real GPU is a result worth reading as-is.
const onCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: onCi ? 75_000 : 40_000,
  expect: { timeout: onCi ? 15_000 : 8_000 },
  retries: onCi ? 2 : 0,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3100",
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
