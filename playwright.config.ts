import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests against the real Worker build, served by wrangler with a
 * database and photo storage of its own (scripts/e2e-server.mjs). Offline use,
 * security headers and size limits only exist there, not in `next dev`.
 */
const PORT = process.env.E2E_PORT ?? '3141'
// 127.0.0.2, not localhost: under WSL a closed port on 127.0.0.1 can hang instead of refusing.
const HOST = process.env.E2E_HOST ?? '127.0.0.2'
const BASE_URL = `http://${HOST}:${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A retry would hide a flaky test: fix it instead.
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? [['list', { printSteps: true }], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL,
    // A Chromium that is already installed, instead of the one from `npx playwright install`.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // A phone in someone's hand is what this app is for.
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
  },
  projects: [
    { name: 'phone' },
    { name: 'desktop', grep: /pages\.spec|@desktop/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: `${BASE_URL}/healthz`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: { E2E_PORT: PORT, E2E_HOST: HOST },
  },
})
