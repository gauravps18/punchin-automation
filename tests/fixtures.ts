import { test as base, chromium, type BrowserContext } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

// Dedicated Chrome profile for the automation. Microsoft's "Stay signed in"
// cookie lives here and survives between runs, so SSO is silent until the
// tenant's sign-in policy forces a fresh login.
export const PROFILE_DIR = path.resolve(process.env.PUNCHIN_PROFILE_DIR ?? 'browser-profile');

// Darwinbox's login cookies (`session`, `SimpleSAMLSessionID`, ...) are
// session cookies: no expiry date. Chrome deletes those on every restart, so
// the profile alone doesn't keep you logged in to Darwinbox. We save them on
// close and add them back on launch. The server can still expire the session;
// then login.ts falls back to SSO, which is silent thanks to the profile.
const SESSION_COOKIES_FILE = path.join(PROFILE_DIR, 'session-cookies.json');

async function restoreSessionCookies(context: BrowserContext): Promise<void> {
  if (!fs.existsSync(SESSION_COOKIES_FILE)) return;
  try {
    const cookies = JSON.parse(fs.readFileSync(SESSION_COOKIES_FILE, 'utf8'));
    await context.addCookies(cookies);
  } catch (err) {
    console.log(`[AUTH] Could not restore session cookies: ${err}`);
  }
}

async function saveSessionCookies(context: BrowserContext): Promise<void> {
  const sessionCookies = (await context.cookies()).filter((c) => c.expires === -1);
  fs.writeFileSync(SESSION_COOKIES_FILE, JSON.stringify(sessionCookies, null, 2), { mode: 0o600 });
}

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
    await restoreSessionCookies(context);

    await use(context);

    await saveSessionCookies(context).catch((err) =>
      console.log(`[AUTH] Could not save session cookies: ${err}`),
    );
    await context.close();
  },

  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

export { expect } from '@playwright/test';
