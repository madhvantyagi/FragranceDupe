import { defineConfig } from '@playwright/test';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.mjs',
  outputDir: process.env.DUBE_E2E_OUTPUT_DIR || 'artifacts/backend-qa/screenshots',
  timeout: 20_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.DUBE_E2E_URL || 'http://127.0.0.1:4177',
    launchOptions: executablePath ? { executablePath } : {},
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'narrow-mobile', use: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true } },
  ],
});
