# Punchin Automation

Automate daily attendance punch-in on the Neurealm Darwinbox portal using Playwright.

## Prerequisites

- Node.js 20+
- npm

## Setup

```bash
# Install dependencies
npm install

```

Google Chrome must be installed: the script drives real Chrome, not Playwright's bundled Chromium.

### First login (one time, then whenever the session expires)

```bash
npm run punchin
```

A Chrome window opens with the automation's own profile (`./browser-profile`). The first time, it isn't logged in: you get a notification, and the script waits up to 4 minutes while you log in by hand (Neurealm SSO → email → password → approve in Microsoft Authenticator). Answer **Yes** to "Stay signed in?". The script then carries on and punches in.

After that, runs reuse the saved Microsoft session with no login. When the company's sign-in policy eventually expires it, the next run notifies you and waits again. If nobody logs in in time, the run fails with a clear message.

## Usage

```bash
# Run punch-in (headed browser)
npm run punchin

# Run in default mode
npm test

# Run headed with debug visibility
npm run test:headed
```

## How It Works

1. **Session check** — Opens the attendance page in a persistent Chrome profile. If the Darwinbox clock shows up, the session is valid.
2. **Manual login when needed** — If not logged in, clicks "Neurealm SSO", which is silent while the saved Microsoft session is valid. If Microsoft asks for input (or login can't be confirmed), shows a desktop notification and waits up to 4 minutes for you to finish the Microsoft login (including Authenticator) in the browser window. Credentials are never stored.
3. **Status check** — Reads the clock component's shadow DOM for "Punched In" status. Also checks the attendance calendar for leave or holiday.
4. **Clock in** — Opens the clock-in dialog, verifies the date, and clicks "Clockin". Confirms success by polling for "Punched In" text.

The script is **idempotent** — safe to run multiple times per day.

## Project Structure

```
punchin-automation/
├── playwright.config.ts    # Playwright configuration
├── IMPLEMENTATION.md       # Detailed implementation notes
├── browser-profile/        # Persistent Chrome profile with the login session (git-ignored)
└── tests/
    ├── fixtures.ts         # Launches Chrome with the persistent profile
    ├── login.ts            # Session check + wait for manual login
    └── punchin.spec.ts     # Punch-in automation
```

## Notes

- All date checks use IST (`Asia/Kolkata`) timezone.
- On first run or after session expiry, log in manually in the browser window (4-minute wait).
- Close any Chrome window still using `browser-profile/` before a run; Chrome locks a profile while it's open.
- Darwinbox's login cookies are browser-session cookies, which Chrome drops on restart, so the script saves them to `browser-profile/session-cookies.json` and restores them at the next launch.
- `browser-profile/` holds live session cookies. Keep it private and never commit it.
