import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4325",
    channel: process.env.CI ? undefined : "chrome",
  },
  webServer: {
    command:
      "PORT=4325 TICK_MS=180 DETECTION_SECONDS=15 LOCAL_DB=memory:// bun start",
    url: "http://127.0.0.1:4325",
    reuseExistingServer: false,
  },
});
