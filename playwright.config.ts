import { defineConfig } from '@playwright/test';
import 'dotenv/config';

export default defineConfig({
  testDir: './tests',
  // Leaves room for the login waits in tests/login.ts (up to ~5 min, mostly
  // the manual Microsoft login) plus the punch-in itself.
  timeout: 420_000,
  retries: 0,
  workers: 1,

  // The browser itself is launched by tests/fixtures.ts with a persistent
  // profile (./browser-profile). These options are passed through to it.
  use: {
    baseURL: 'https://neurealm.darwinbox.in',
    headless: false,
    viewport: { width: 1280, height: 720 },
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
  },
});
