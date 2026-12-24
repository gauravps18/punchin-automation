import { execFileSync } from 'child_process';
import type { Locator, Page } from '@playwright/test';

export const ATTENDANCE_URL = '/ms/time/432248/attendance';

const MICROSOFT_LOGIN_HOST = 'login.microsoftonline.com';

// The waits below add up; keep the total under the test timeout in
// playwright.config.ts.

// How long the attendance page gets to show either the clock or the login page.
const PAGE_LOAD_WAIT_MS = 20_000;
// How long SSO gets to log in without any user action.
const SILENT_SSO_WAIT_MS = 30_000;
// Silent SSO passes through Microsoft briefly. Staying there this long means
// it wants input. Keep it short: Authenticator requests expire quickly.
const MICROSOFT_SETTLE_MS = 10_000;
// How long to wait for the user to complete a manual login.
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

function isOnMicrosoftLogin(page: Page): boolean {
  return URL.canParse(page.url()) && new URL(page.url()).hostname === MICROSOFT_LOGIN_HOST;
}

/**
 * Wait for SSO to either log in silently or stop at a Microsoft page (email,
 * password, account picker, MFA...). Returns 'unknown' if neither happens.
 */
async function waitForSsoOutcome(
  page: Page,
  clock: Locator,
): Promise<'logged-in' | 'microsoft' | 'unknown'> {
  const deadline = Date.now() + SILENT_SSO_WAIT_MS;
  let onMicrosoftSince: number | null = null;

  while (Date.now() < deadline) {
    if (await clock.isVisible()) return 'logged-in';

    if (isOnMicrosoftLogin(page)) {
      onMicrosoftSince ??= Date.now();
      if (Date.now() - onMicrosoftSince >= MICROSOFT_SETTLE_MS) return 'microsoft';
    } else {
      onMicrosoftSince = null;
    }
    await page.waitForTimeout(500);
  }
  return isOnMicrosoftLogin(page) ? 'microsoft' : 'unknown';
}

/**
 * Open the attendance page and make sure we're logged in.
 *
 * Logged in = the Darwinbox clock component renders. If the session has
 * expired, try SSO first: it is silent while the Microsoft login in the
 * browser profile is valid. Only if that doesn't log us in, notify the user
 * and wait for them to finish the login in the open browser window. Fails
 * with a clear message if nobody completes the login in time.
 */
export async function ensureLoggedIn(page: Page): Promise<void> {
  await page.goto(ATTENDANCE_URL, { waitUntil: 'domcontentloaded' });

  const clock = page.locator('dbx-ds-bluebar-clock');
  const ssoLink = page.getByRole('link', { name: /neurealm sso/i });

  // An active session shows the clock; an expired one redirects to the login page.
  await clock
    .or(ssoLink)
    .first()
    .waitFor({ state: 'visible', timeout: PAGE_LOAD_WAIT_MS })
    .catch(() => {});

  if (await clock.isVisible()) {
    console.log('[AUTH] Session is valid.');
    return;
  }

  console.log(`[AUTH] Not logged in (at ${page.url()}). Trying SSO.`);
  if (await ssoLink.isVisible()) {
    // Don't let a slow navigation hold up the checks below.
    await ssoLink
      .click({ timeout: 5_000, noWaitAfter: true })
      .catch((err) => console.log(`[AUTH] Could not click the SSO link: ${err}`));
  } else {
    console.log('[AUTH] SSO link not found.');
  }

  const outcome = await waitForSsoOutcome(page, clock);
  if (outcome !== 'logged-in') {
    notify(
      outcome === 'microsoft'
        ? 'Microsoft sign-in needed. Complete it in the open browser window.'
        : "Couldn't confirm login. Check the open browser window.",
    );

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
  }

  console.log('[AUTH] Logged in.');
  if (!page.url().includes(ATTENDANCE_URL)) {
    await page.goto(ATTENDANCE_URL, { waitUntil: 'domcontentloaded' });
  }
}
