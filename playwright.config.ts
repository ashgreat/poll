import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.PORT ?? 3000)

/**
 * End-to-end tests run against the dev server and the database from
 * `.env.local`. They sign in through the development shortcut, and create
 * many polls, so the server must be started with DEV_LOGIN=1 and
 * DISABLE_RATE_LIMITS=1 (the `webServer` below does that).
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'en-US',
    timezoneId: 'America/Chicago',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    env: { DEV_LOGIN: '1', DISABLE_RATE_LIMITS: '1' },
    timeout: 120_000,
  },
})
