import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:5199';

export default defineConfig({
  testDir: 'e2e',
  // Not *.test.ts: Jest would pick those up.
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // Drags are timed against real frames, so a busy machine makes them fail.
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ].map(({ name, use }) => ({
    name,
    use: { ...use, viewport: { width: 1400, height: 700 }, deviceScaleFactor: 1 },
  })),
  webServer: {
    command: 'vite e2e --config vite.config.ts --port 5199 --strictPort',
    url,
    reuseExistingServer: !process.env.CI,
  },
});
