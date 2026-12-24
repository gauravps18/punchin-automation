# Punchin Automation — Implementation Details

## Overview

Automated daily attendance punch-in on the Neurealm Darwinbox portal using Playwright with TypeScript. The automation handles Microsoft SSO login, session persistence, and idempotent clock-in.

---

## Architecture

A single Playwright project runs `tests/punchin.spec.ts`. Instead of Playwright's throwaway browser context, `tests/fixtures.ts` overrides the `context` and `page` fixtures with `chromium.launchPersistentContext('./browser-profile', { channel: 'chrome' })`. The profile folder keeps Microsoft's long-lived "Stay signed in" cookie between runs, so Darwinbox's SSO signs back in silently until the tenant's sign-in policy forces a fresh login.

Darwinbox's own login cookies (`session`, `SimpleSAMLSessionID`, `authSource`, …) are *session* cookies with no expiry date, and Chrome deletes those on every restart, even in a persistent profile. So the fixture saves all session cookies to `browser-profile/session-cookies.json` when it closes Chrome and adds them back with `context.addCookies()` at the next launch. If Darwinbox has expired the session on the server anyway, `login.ts` clicks Neurealm SSO and the persistent Microsoft cookie signs back in silently.

---

## Authentication (`tests/login.ts`)

No credentials are stored or typed by the script. `ensureLoggedIn(page)`:

1. Opens the attendance URL and waits up to 20s for the `dbx-ds-bluebar-clock` component. If it renders, the session is valid.
2. Otherwise, clicks **Neurealm SSO** if the Darwinbox login page is showing, and gives SSO up to 30 seconds to log in silently. It shows a macOS notification only if the browser stays on `login.microsoftonline.com` for 10 seconds ("Microsoft sign-in needed…") or the 30 seconds run out ("Couldn't confirm login…").
3. Waits up to **4 minutes** for the user to finish the Microsoft login by hand (password + Microsoft Authenticator approval). The clock component sits in Darwinbox's top bar, so it appears on whichever page the login lands on.
4. Navigates back to the attendance URL if needed.
5. If the login isn't completed in time, shows a failure notification and throws a clear error.

---

## Punch-In (`tests/punchin.spec.ts`)

### Step 1: Check if Already Punched In

- Locates the `dbx-ds-bluebar-clock` custom web component in the page header.
- Reads text from its **shadow DOM** (since "Punched In" is rendered inside shadow root).
- If "Punched In" is found → logs `[SKIP]` and exits.

### Step 2: Check for Leave or Holiday

- Gets today's date number in IST (`Asia/Kolkata` timezone).
- Iterates through all `ui-calender-cell` elements in the attendance calendar.
- Finds the cell where `.cell-title span.title` matches today's date.
- Checks all `ui-attendance-status` elements within that cell for "On Leave" or "Holiday" text.
- If found → logs `[SKIP]` with the status and exits.

### Step 3: Clock In

1. Click the `dbx-ds-bluebar-clock` component to open the clock-in dialog.
2. Wait for `.dialog-container` to become visible.
3. Verify the dialog header (`.dialog-header .main-heading`) contains **"Let's Get to Work"**.
4. Verify the date in `[slot="content"] .date-wrapper` matches today's date formatted as `"Thu, 09 Apr 2026"` (en-GB, IST timezone).
5. Click the **"Clockin"** button located at `[slot="footer"] dbx-ds-button`.
6. Poll the shadow DOM of `dbx-ds-bluebar-clock` until "Punched In" text appears (15s timeout).
7. Log `[OK] Punched in successfully.`

---

## Playwright Configuration (`playwright.config.ts`)

| Setting             | Value                                    |
|---------------------|------------------------------------------|
| Base URL            | `https://neurealm.darwinbox.in`          |
| Test timeout        | 420 seconds (room for a manual login)    |
| Action timeout      | 30 seconds                               |
| Navigation timeout  | 60 seconds                               |
| Viewport            | 1280 x 720                               |
| Headless            | `false` (runs with visible browser)      |
| Workers             | 1 (sequential execution)                 |
| Retries             | 0                                        |

---

## Project Structure

```
punchin-automation/
├── package.json
├── tsconfig.json
├── playwright.config.ts
├── IMPLEMENTATION.md       # This file
├── browser-profile/        # Persistent Chrome profile (git-ignored)
└── tests/
    ├── fixtures.ts         # Persistent-profile context/page fixtures
    ├── login.ts            # Session check + wait for manual login
    └── punchin.spec.ts     # Main punch-in automation
```

---

## Running

```bash
# Install dependencies
npm install

# Requires Google Chrome installed (channel: 'chrome')

# Run automation (headed)
npm run punchin

# Run automation (default mode)
npm test
```

---

## Key Implementation Details

- **Shadow DOM access**: The Darwinbox clock component (`dbx-ds-bluebar-clock`) renders its content inside shadow DOM. Standard Playwright locators can't see this text, so `element.evaluate()` is used to read `shadowRoot.textContent`.
- **IST timezone**: All date checks use `Asia/Kolkata` timezone to match the portal's expected dates regardless of the machine's local timezone.
- **Idempotent**: Safe to run multiple times per day — it checks status before acting.
- **Manual login on expiry**: When the saved Microsoft session expires, the run notifies the user and waits 4 minutes for a manual login (including Authenticator) before failing with a clear message.
