# RAM Guardian v1.0 — Real Chrome Profile Test Guide

These are manual release checks for two separately installed Google Chrome profiles. Automated Playwright contexts are not a substitute. Do not mark a check as passed until it has been run in branded Chrome.

## Setup

### Preconditions

- Google Chrome 116 or later is installed.
- A reachable RAM Guardian backend is running over HTTPS, or locally on `http://localhost:4000`.
- The backend has its own disposable/deployed PostgreSQL database, migrations applied, and production secrets configured. Do not use the live PostgreSQL integration test database for this manual procedure.
- The extension has been built from this checkout:

  ```bash
  npm ci
  npm run build
  ```

- The unpacked extension is at `apps/extension/dist`.
- Profile A and Profile B are different Chrome profiles. Use different test accounts or intentionally share one account when testing transfer behavior.

For every check below, record the run date and Chrome version. Keep **Actual result** and **Pass/Fail** blank until the check is performed.

## Load and configure Profile A

### Preconditions

- The build completed and `apps/extension/dist/manifest.json` reports version `1.0.0`.
- The backend is reachable from this machine.

### Steps

1. In Chrome Profile A, open `chrome://extensions`.
2. Enable **Developer mode**, choose **Load unpacked**, and select `apps/extension/dist`.
3. Confirm RAM Guardian appears enabled with no manifest or service-worker errors.
4. Open the extension dashboard and navigate to **Settings → Sharing preferences**.
5. Set **Server URL** to the reachable backend origin. For a remote server use HTTPS. Grant the requested server host access from the user-gesture button.
6. Register or sign in to a test account. Confirm the Profile A device is shown.

### Expected result

The extension loads, the configured backend is reachable, and Profile A is authenticated and registered as a device.

**Actual result:**  
**Pass/Fail:**  

## Load and configure Profile B

### Preconditions

- Profile A setup is complete.
- Profile B is a separate Chrome profile.

### Steps

1. In Chrome Profile B, open `chrome://extensions`.
2. Enable **Developer mode**, choose **Load unpacked**, and select the same `apps/extension/dist`.
3. Set the same backend origin in **Settings → Sharing preferences** and grant server host access.
4. Register or sign in to the intended receiving test account. Confirm the Profile B device is shown.

### Expected result

Profile B loads and authenticates independently. Both profiles communicate with the same backend.

**Actual result:**  
**Pass/Fail:**  

## Manual release checks

### 1. Dashboard and real tab detection

**Preconditions:** Profiles A and B have the extension loaded. Several ordinary HTTP/HTTPS tabs are open in Profile A.

**Steps:** Open RAM Guardian’s dashboard in Profile A and inspect the tab list. Open another website tab and return to the dashboard.

**Expected result:** Open tabs and their supported metadata appear and update. Browser-internal/restricted pages are identified as unsupported rather than managed.

**Actual result:**  
**Pass/Fail:**  

### 2. Send selected tabs and receive only the selection

**Preconditions:** Both profiles are authenticated to the same reachable backend. Profile A has at least three ordinary HTTP/HTTPS tabs open.

**Steps:**
1. In Profile A, select exactly two tabs and choose **Share**.
2. Review the selected URLs, create a code, and note the expiry.
3. In Profile B, open Share Center → Receive tabs and enter the code.
4. Verify the preview’s titles and URLs. Select only one of the two tabs.
5. Choose **Receive** and explicitly confirm **Open tabs**.

**Expected result:** The preview contains the transfer’s tabs; only the one selected URL opens in Profile B, after confirmation. The code cannot be claimed again.

**Actual result:**  
**Pass/Fail:**  

### 3. Invalid, unauthorized, revoked, expired, and reused codes

**Preconditions:** Both profiles are signed in; Profile A can create transfers.

**Steps:**
1. Enter a malformed code in Profile B and request a preview.
2. Enter a well-formed but unknown code.
3. Create and revoke a pending transfer from Profile A; try to preview it in Profile B.
4. Create another transfer with the shortest available expiry, wait until it expires, and try to preview it.
5. Successfully receive a separate transfer, then try the same code again.
6. If a third test account is available, attempt to view the sender’s transfer details from that unrelated account.

**Expected result:** Malformed input is rejected locally; unknown, revoked, expired, reused, and unauthorized access attempts are rejected by the backend with no URLs opened. The unrelated account cannot view another user’s transfer details.

**Actual result:**  
**Pass/Fail:**  

### 4. Never Pause protections

**Preconditions:** Profile A has at least two inactive HTTP/HTTPS tabs on test pages. Website access is granted if the test site requires media control.

**Steps:**
1. In Profile A, set **Never Pause This Tab** on one tab.
2. Add the test website to Protected websites.
3. Run **Optimize Now** or wait for automatic management.
4. Repeat while the selected tabs are inactive. If a tab is already paused, protect it and observe the resume behavior.

**Expected result:** Individual and domain-protected tabs are not automatically managed; newly protected paused tabs resume. Tabs remain open.

**Actual result:**  
**Pass/Fail:**  

### 5. Share & Sleep after closing the sender panel

**Preconditions:** Profile A has unprotected inactive test tabs and **Offer Share & Sleep** is enabled. Both profiles are authenticated.

**Steps:**
1. Create a transfer in Profile A and close its Share Center panel/window.
2. Claim the transfer in Profile B.
3. Wait for the background status alarm (up to a few minutes), then reopen Share Center in Profile A.
4. Review the offer and choose **Keep running**. Repeat once and explicitly confirm **Manage tabs**.
5. Verify the original tabs are still open. Repeat with a protected source tab.

**Expected result:** The offer appears without the sender panel remaining open. No original tab is closed or discarded. Management occurs only after explicit confirmation and protected tabs remain protected.

**Actual result:**  
**Pass/Fail:**  

### 6. Pending transfer after service-worker termination/restart

**Preconditions:** A transfer is pending from Profile A and its Share & Sleep metadata has been saved. Chrome DevTools for the Profile A extension service worker is available.

**Steps:**
1. Open `chrome://extensions`, locate RAM Guardian, and open its **service worker** inspection view.
2. In DevTools, open **Application → Service Workers** and stop the extension service worker.
3. Close DevTools. Leave the transfer pending; claim it in Profile B.
4. Reopen RAM Guardian in Profile A to wake the extension. Wait for its alarm-driven check and revisit Share Center.

**Expected result:** The worker starts again, recovers pending metadata and its alarm, observes the successful claim, and shows the appropriate offer. No tab is automatically closed or discarded.

**Actual result:**  
**Pass/Fail:**  

### 7. QR receiving with a camera

**Preconditions:** Profile A is authenticated and has created a pending transfer. A phone or camera device can scan the QR code displayed by Profile A.

**Steps:**
1. Display the QR on Profile A and scan it using the camera on a separate device.
2. Open the receiving URL on Profile B’s machine/profile if needed.
3. Continue into RAM Guardian. If continuation is unavailable, use manual code entry.
4. Inspect the preview. Do not confirm yet.

**Expected result:** The receiving page accepts a correctly formed code, offers extension continuation or manual fallback, and the extension verifies the transfer and displays its preview. Scanning alone does not claim the transfer or open tabs.

**Actual result:**  
**Pass/Fail:**  

### 8. Workspace save and restore

**Preconditions:** Profile A has at least two ordinary HTTP/HTTPS tabs open; one can be placed in a tab group.

**Steps:**
1. Save a workspace from the current window.
2. Close or navigate away from the saved tabs.
3. Restore the workspace in the same profile.
4. Confirm tab order and applicable group/pinned properties.

**Expected result:** The workspace is saved and restored from stored URL data; unsafe/non-web URLs are not opened.

**Actual result:**  
**Pass/Fail:**  

### 9. Memory measurement

**Preconditions:** Profile A has RAM Guardian loaded in a Chrome version supporting `chrome.system.memory`.

**Steps:** Open the popup/dashboard memory view and compare displayed capacity/available memory against Chrome’s current API-backed reading or system information.

**Expected result:** Values are populated from `chrome.system.memory`, not a fabricated constant; utilization is within valid bounds.

**Actual result:**  
**Pass/Fail:**  

### 10. Optional media pause and resume

**Preconditions:** Website access has been granted through RAM Guardian’s Settings using Chrome’s permission prompt. A safe test page has a muted looping HTML5 video.

**Steps:** Start the video, switch away, run **Optimize Now**, inspect the tab state, then reactivate the tab.

**Expected result:** The supported media is paused and resumed where page access permits. The tab remains loaded/open. Sites that block injection are reported unsupported; RAM Guardian does not promise universal JavaScript suspension.

**Actual result:**  
**Pass/Fail:**  

## Final record

- **Tester:**  
- **Date/time and time zone:**  
- **Chrome version:**  
- **RAM Guardian build/commit:**  
- **Backend origin (no credentials):**  
- **Failed checks / relevant error text (redact tokens, codes, URLs if sensitive):**

## Recorded automated and backend results

Run date: 2026-12-07, Windows 11, Node.js 20+, PostgreSQL 17.11 (local). These are automated or scripted HTTP checks, not branded-Chrome results.

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm test` | PASS: 117 tests (shared 23, extension 45, server 49) |
| `npm run build` | PASS: manifest `1.0.0`, host permission `http://localhost/*` |
| Release build with `VITE_DEFAULT_SERVER_URL=https://…` | PASS: default URL baked in, host permission is that origin only. An `http://` value is refused. |
| `npm run test:e2e` | PASS: 7 tests (Playwright Chromium) |
| `npm run test:integration`: sharing E2E | PASS: 1 test (two isolated Chromium contexts, not real profiles) |
| `npm run test:integration`: live PostgreSQL | NOT TESTED: skipped because `RAM_GUARDIAN_TEST_DATABASE_URL` was not set. Run `scripts/run-live-postgres-test.ps1`. |
| `git diff --check` | PASS |
| `npm audit --omit=dev` | PASS: 0 vulnerabilities |
| `npm audit` (including dev tooling) | 9 dev-only advisories (6 moderate, 1 high, 2 critical) in Vite, Vitest, esbuild, and Drizzle Kit. Not in the production dependency tree. |

Development database: `ram_guardian_dev` on `localhost:5432`, owned by the non-superuser role `ram_guardian_dev_user`, with PUBLIC connect revoked. Migration `0000_init` applied, creating 8 tables. Verified `current_database()` and `current_user` before migrating.

Live backend over HTTP (`npm run dev -w @ram-guardian/server` code path, `ram_guardian_dev`), all PASS:

- `GET /api/health` returns 200 with the database up. With an unreachable database it returns 503 `database_unavailable`, and the error is logged with its root cause.
- Invalid environment (bad `DATABASE_URL`, short `SHARE_CODE_PEPPER`) stops startup with a clear message.
- Register, login (case-insensitive email), `/users/me`, logout. After logout, the token is rejected. Session cookie is `HttpOnly`. Responses never contain the password or hash.
- Duplicate email returns 409. Weak password returns 400. Wrong password and unknown user both return 401. Bogus or missing token returns 401.
- Device registration for two users. A user cannot create or claim a transfer with another user's device.
- Transfer create, preview, claim. A duplicate claim returns 409. Revoke by a non-owner returns 404, and a revoked code returns 410 `revoked`. An expired code (backdated in the dev DB) returns 410 `expired`, and the startup maintenance job marked it expired. A `javascript:` URL is rejected.
- Workspaces: create, update, list, delete. Another user's workspace returns 404.
- Analytics: events recorded and counted in summary and history. Invalid event type returns 400. Out-of-range `days` and `pageSize` return 400.
- CORS: a foreign web origin is not allowed.

## Live release scenarios (automated, real backend)

`npm run test:release-live` drives the built extension in two separate Chromium profiles. It runs against the real development backend (`apps/server/dist`, port 4100) and the real `ram_guardian_dev` PostgreSQL database, and refuses to run against any other database. Result on 2026-12-07: **22/22 PASS**.

| Area | Check | Result |
| --- | --- | --- |
| Profile A | Dashboard opens | PASS |
| Profile A | Popup opens; memory gauge matches `chrome.system.memory` | PASS |
| Profile A | Sign-up in the UI; device is registered even when the page closes immediately | PASS |
| Profile A | "Never pause this tab" survives Optimize Now; no tab closed or discarded | PASS |
| Profile A | Workspace saved (cloud sync confirmed on the server); tabs closed; restore reopens them | PASS |
| Profile B | Independent sign-up and device registration (different device id) | PASS |
| Profile B | Sign out; wrong password rejected; sign back in | PASS |
| Cross-profile | A creates a transfer in the UI (includes a protected tab); QR image generated; Share & Sleep metadata stored | PASS |
| Cross-profile | A's service worker terminated while the transfer is pending; restarts with metadata and alarm intact | PASS |
| Cross-profile | B previews, selects 1 of 2 tabs, and nothing opens until "Open tabs" is confirmed | PASS |
| Cross-profile | Duplicate claim, revoked code, expired code, unknown code and malformed code are all rejected in the UI | PASS |
| Cross-profile | QR landing page validates the code; "Continue in RAM Guardian" opens the preview without opening tabs | PASS |
| Cross-profile | Share & Sleep offer appears through the alarm with the sender page closed | PASS |
| Cross-profile | "Manage tabs" keeps every tab open and undiscarded; the protected tab stays PROTECTED | PASS |
| Cross-profile | B receives a saved workspace shared from A | PASS |
| Resilience | Backend stopped: clear "Cannot reach the RAM Guardian server" error; Tab Manager works; session kept | PASS |
| Resilience | Backend restarted: same session works without signing in again | PASS |
| Resilience | Network offline: clear error; local features work; recovers when back online | PASS |
| Safety | No unexpected tab closure in either profile across the whole run | PASS |

## Google Chrome profile results

On 2026-12-07 the full scenario set ran in **installed Google Chrome 158.0.8127.108** with `npm run test:release-live:chrome`. It used two separate Chrome processes with their own user-data directories (Profile A and Profile B). RAM Guardian was installed into each profile on its own, through Chrome's DevTools `Extensions.loadUnpacked` method, against the real backend and `ram_guardian_dev`. Result: **22/22 PASS**, the same checks as the table above. This covers the Profile A, Profile B and cross-profile checks, plus backend stopped, backend restarted, service-worker restart and network offline.

| Item | Status |
| --- | --- |
| Live PostgreSQL integration test (`scripts/run-live-postgres-test.ps1`, `ram_guardian_test`) | PASS, run by the user on 2026-12-07 (password entered at the hidden prompt) |
| Checklist in Google Chrome, two independent profiles | PASS, 22/22 |
| Same checks in the Chromium profiles | PASS, 22/22 |
| Scanning the QR with a phone camera | NOT TESTED. Not claimed. The QR image, landing page, code validation, extension handoff and manual-code fallback are tested. |

Notes: the profiles were fresh test profiles created for the run, not the user's everyday profiles, and Chrome ran headless (`--headless=new`, same browser build). The sections 1–10 fields above remain available for an optional hands-on pass.

## Production deployment (Render + Neon)

Deployed 2026-12-07: API at `https://ram-guardian-api.onrender.com` (Render free web service, Node 22), database on Neon PostgreSQL. `render.yaml` and [docs/deployment.md](docs/deployment.md) describe the setup.

| Check | Result |
| --- | --- |
| `GET /api/health` (database reachable) | PASS |
| HTTPS with HSTS, CSP, nosniff and frame protection headers | PASS |
| CORS allows only `chrome-extension://cdoieaajfbdmfjdjpdjcomcfmamggomi`; other origins refused | PASS |
| Live API checks: auth, devices, transfers (claim, duplicate, revoke, ownership), workspaces, analytics, validation, logout | PASS, 41/41 |
| Production extension build: default Server URL and the only host permission are the Render origin | PASS |
| Two fresh Google Chrome 158 profiles on the production build, no settings changed: sign-up, share, confirm-to-open receive, duplicate rejection, live QR landing page, sender tab kept | PASS, 8/8 |
| Chrome Web Store package `ram-guardian-extension-1.0.0.zip` (manifest at root, no source maps) | Built; upload is a manual step |

The live checks created a few accounts with `@example.test` emails in the production database.


## Memory reduction (Google Chrome 158, Windows 11)

8 heavy local pages (~60 MB JS heap + 4,000 DOM nodes each) plus the popup. Memory = sum over the profile's
`chrome.exe` processes (Windows `PrivatePageCount`), 6 s after the action. Driven through the real popup.

| Action | Private memory before → after | Tabs still open | Result |
| --- | --- | --- | --- |
| Optimize Now, unloading off (pause only) | 1235 MB → 1281 MB (no saving) | 8/8 | Pausing does not free memory |
| Turn on **Unload idle tabs**, Optimize Now (dev build) | 1233 MB → 490 MB (−743 MB, −60%) | 8/8, all unloaded | PASS |
| Same, production build | 1231 MB → 469 MB (−762 MB, −62%) | 8/8, all unloaded | PASS |
| Click an unloaded tab | page reloads | — | PASS |
