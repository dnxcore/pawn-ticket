import { defineConfig } from '@playwright/test';

// Runs against the local network. Start it first: npm run demo:local -- --no-page
export default defineConfig({
  testDir: 'tests',
  timeout: 180_000,
  expect: { timeout: 60_000 }, // each step waits for real transactions to settle
  fullyParallel: true,
  workers: 2,
  retries: 0,
  use: {
    baseURL: 'http://localhost:5199',
    actionTimeout: 60_000,
    trace: 'retain-on-failure',
    launchOptions: process.env.CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: {
    command: 'npx vite web --port 5199 --strictPort',
    env: { VITE_NETWORK: 'local' },
    url: 'http://localhost:5199',
    reuseExistingServer: false,
  },
});
