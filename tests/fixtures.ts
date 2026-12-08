import { test as base, chromium, type BrowserContext } from '@playwright/test';
import * as path from 'path';

// Dedicated Chrome profile for the automation. Microsoft's "Stay signed in"
// cookie lives here and survives between runs, so SSO is silent until the
// tenant's sign-in policy forces a fresh login.
export const PROFILE_DIR = path.resolve('browser-profile');

export const test = base.extend<{ context: BrowserContext }>({
  context: async ({ baseURL, viewport, headless, actionTimeout, navigationTimeout }, use) => {
    const context = await chromium.launchPersistentContext(PROFILE_DIR, {
      channel: 'chrome', // real Google Chrome, not the bundled Chromium
      headless,
      viewport,
      baseURL,
    });
    if (actionTimeout) context.setDefaultTimeout(actionTimeout);
    if (navigationTimeout) context.setDefaultNavigationTimeout(navigationTimeout);

    await use(context);
    await context.close();
  },

  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

export { expect } from '@playwright/test';
