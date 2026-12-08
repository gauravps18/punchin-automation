import { execFileSync } from 'child_process';
import type { Page } from '@playwright/test';

export const ATTENDANCE_URL = '/ms/time/432248/attendance';

// How long to wait for a manual login when the session has expired.
// Must stay below the test timeout in playwright.config.ts.
const MANUAL_LOGIN_WAIT_MS = 4 * 60 * 1000;

/** Show a desktop notification (macOS only; elsewhere just logs). */
export function notify(message: string): void {
  console.log(`[NOTIFY] ${message}`);
  if (process.platform !== 'darwin') return;
  try {
    // Message passed as an argument, not interpolated into the script.
    execFileSync('osascript', [
      '-e', 'on run argv',
      '-e', 'display notification (item 1 of argv) with title "Punch-in" sound name "Glass"',
      '-e', 'end run',
      message,
    ]);
  } catch {
    // Notifications are best-effort.
  }
}

/**
 * Open the attendance page and make sure we're logged in.
 *
 * Logged in = the Darwinbox clock component renders. If it doesn't, the
 * session has expired: notify the user and wait for them to log in by hand
 * in the open browser window (password + Authenticator approval). Fails with
 * a clear message if nobody completes the login in time.
 */
export async function ensureLoggedIn(page: Page): Promise<void> {
  await page.goto(ATTENDANCE_URL, { waitUntil: 'domcontentloaded' });

  const clock = page.locator('dbx-ds-bluebar-clock');
  const loggedIn = await clock
    .waitFor({ state: 'visible', timeout: 20_000 })
    .then(() => true)
    .catch(() => false);

  if (loggedIn) {
    console.log('[AUTH] Session is valid.');
    return;
  }

  console.log(`[AUTH] Not logged in (at ${page.url()}).`);
  notify('Session expired. Log in to Darwinbox in the open browser window.');

  // Save a click: if we're on the Darwinbox login page, start the SSO flow.
  const ssoLink = page.getByRole('link', { name: /neurealm sso/i });
  if (await ssoLink.isVisible().catch(() => false)) {
    await ssoLink.click().catch(() => {});
  }

  try {
    // The clock sits in Darwinbox's top bar, so it appears on whichever
    // page the login lands on. The locator keeps waiting across navigations.
    await clock.waitFor({ state: 'visible', timeout: MANUAL_LOGIN_WAIT_MS });
  } catch {
    notify('Punch-in FAILED: login was not completed. Run `npm run punchin` and log in.');
    throw new Error(
      `Not logged in after waiting ${MANUAL_LOGIN_WAIT_MS / 60_000} min. ` +
        'Run `npm run punchin` and complete the Microsoft login in the browser window.',
    );
  }

  console.log('[AUTH] Logged in.');
  if (!page.url().includes(ATTENDANCE_URL)) {
    await page.goto(ATTENDANCE_URL, { waitUntil: 'domcontentloaded' });
  }
}
