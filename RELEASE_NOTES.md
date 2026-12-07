# RAM Guardian v1.0.0

## Overview

RAM Guardian v1.0.0 is a Chrome Manifest V3 extension with an optional PostgreSQL-backed service for account-based sharing, workspace sync, and cloud analytics. Local tab management and workspaces continue to work without an account or backend.

## Existing capabilities

- Capability-based inactive-tab background activity management. Supported HTML media and cooperating sites can pause/resume; otherwise Chrome’s native throttling applies. Pausing never closes tabs.
- Opt-in **Unload idle tabs** (off by default): discards idle, unprotected tabs after a configurable delay (sooner under memory pressure) and on Optimize Now / Gaming Mode. This is what actually frees memory: 8 heavy tabs in Google Chrome 158 went from 1233 MB to 490 MB private memory (−743 MB, −60%); pausing alone freed nothing measurable. Tabs are never closed and reload when opened.
- Per-tab and per-website Never Pause protections.
- System memory readings through Chrome’s `system.memory` API.
- Tab inspection, duplicate detection, and workspace save/restore/import/export.
- Authenticated tab transfers with a one-time code or QR handoff, receiver preview, selected-tab claim, and explicit confirmation before URLs open.
- Alarm-driven Share & Sleep status observation, persistent pending transfer metadata, protection rechecks, and explicit user confirmation before original tabs are managed.
- Local analytics and opt-in cloud analytics/workspace synchronization.
- PostgreSQL backend for authentication, devices, transfers, workspaces, and analytics.

## Verified defects fixed

- Serialized Share & Sleep storage updates to avoid losing transfer entries during an in-flight status check.
- Prevented transfer revocation from racing a successful claim and deleting its selected tab data.
- Changed cloud analytics upload cursors to avoid dropping distinct events with equal timestamps.
- Changed cloud workspace synchronization to retrieve all paginated workspaces.
- Updated the production ORM and validation dependency versions for reported advisories and adjusted validation typing for the new Zod API.
- Aligned all workspace package and generated extension versions to `1.0.0`.
- Server error logs no longer include database query parameters. Drizzle's "Failed query" message embeds bound values (for example a registering user's email and bcrypt hash), and these were logged verbatim. Logs now redact the params and include the driver's root cause (for example `28P01 password authentication failed`), which was previously not logged at all.
- Sign-in now registers the profile's device before showing the signed-in state. Previously, closing the page right after sign-in could abort device registration and leave the profile without a device. This also made the cross-profile E2E test intermittently fail.
- Tab action menus no longer render underneath the following card.
- UI refresh (no feature changes): new visual system for the dashboard, popup and side panel, with a memory ring gauge, gradient accents and clearer stat tiles. The dashboard is now responsive: below 1024px the sidebar becomes a top navigation bar, which fixes overflow and clipped text on narrow windows. Memory colors now follow the configured thresholds everywhere.
- Release builds can set the production API origin with `VITE_DEFAULT_SERVER_URL` (HTTPS only, enforced at build). Without it, local builds keep the `http://localhost:4000` development default. When it is set, the manifest's host permission is that origin instead of `http://localhost/*`.

## Supported environment

- Chrome 116 or later, Manifest V3.
- Node.js 20 or later and npm 10 or later for build/server/test commands.
- PostgreSQL 14 or later for the backend. Verified locally on PostgreSQL 17.11 with a dedicated development database (`ram_guardian_dev`, non-superuser role) separate from the integration-test database (`ram_guardian_test`).
- The automated browser suite uses isolated Playwright Chromium profiles; this is not equivalent to testing two independently installed Google Chrome profiles.

## Required configuration

For a backend installation, copy `apps/server/.env.example` to `apps/server/.env` and set at minimum:

- `DATABASE_URL` for the backend database.
- `SHARE_CODE_PEPPER` to a unique random secret of at least 32 characters.
- In production, `NODE_ENV=production`, `ALLOW_ANY_EXTENSION_ORIGIN=false`, and `CORS_ORIGINS` to the published extension origin.
- Set `TRUST_PROXY=true` only when the server is behind a correctly configured TLS-terminating reverse proxy.
- Keep secrets in a deployment secret store; never commit `.env` files.

The extension’s **Settings → Sharing preferences → Server URL** defaults to `http://localhost:4000` in local builds; this is for local development only. Build a release with `VITE_DEFAULT_SERVER_URL=https://<your-api-origin>` so the default and the host permission target the production backend. The v1.0.0 deployment uses `https://ram-guardian-api.onrender.com` (Render + Neon); see [docs/deployment.md](docs/deployment.md).

## Installation and startup

1. Install dependencies and build all workspaces:

   ```bash
   npm ci
   npm run build
   ```

2. For local extension use, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `apps/extension/dist`.
3. For the backend, create the database/user, configure `apps/server/.env`, run `npm run db:migrate`, then `npm run dev:server` for local development. For production, run migrations using the deployed migration bundle and packaged `apps/server/drizzle` migrations, then start with `npm start -w @ram-guardian/server` behind HTTPS.
4. See [README.md](./README.md), [docs/security.md](./docs/security.md), and [docs/testing.md](./docs/testing.md) for setup, deployment hardening, and automated test commands.

## Security and dependency review

- **Production dependency audit:** `npm audit --omit=dev` reported zero vulnerabilities in the verification run.
- **Full dependency audit:** `npm audit` reported 9 development dependency advisories: 6 moderate, 1 high, and 2 critical. Affected tooling includes Vite, Vitest/`@vitest/mocker`/`tinypool`, esbuild, and Drizzle Kit’s esbuild-kit loader. The Vite/esbuild findings concern development server/build tooling; Vitest/tinypool findings concern running tests; Drizzle Kit findings concern development migration generation. They are not in the production dependency tree. No broad toolchain migration was applied because the suggested fixes cross major tooling versions and require separate compatibility validation.
- **Safe update check:** `npm audit fix --dry-run` left the same 9 advisories; npm only offered fixes with `--force`, including major toolchain upgrades (Vitest 5, newer Vite/esbuild, and Drizzle Kit 0.31). No dependency files were changed for this check. No non-breaking security update was verified as safe and sufficient to clear the findings; keep development servers private and Vitest UI disabled until a separately validated compatible toolchain update is available.
- **Advisory classification:** Critical — `tinypool` prototype-pollution-to-RCE advisories, plus Vitest UI arbitrary file read/execute when its UI server is exposed; High — Vite/`launch-editor` Windows path validation bypass; Moderate — `@vitest/mocker` path traversal/code injection, esbuild development-server exposure, other Vite path/editor issues, `vite-node`, and Drizzle Kit’s `@esbuild-kit`/esbuild dependency chain. Current installed versions include Vitest 2.1.9, Vite 5.4.21, Drizzle Kit 0.28.1, and esbuild 0.24.2. These advisories affect developer/CI tooling when used in the relevant modes, not the production server/extension dependency set. The full audit is therefore not clean; run tools only in trusted development environments and do not expose Vite/Vitest development services publicly.
- `http://*/*` and `https://*/*` host patterns are optional and requested only after a user action for supported media management.
- The QR handoff exposes the extension dashboard HTML and generated assets as web-accessible resources to HTTPS origins and local loopback. This supports a QR hosted on any configured HTTPS backend, but broadens which sites can request those read-only extension resources.
- API sessions use short-lived bearer tokens in extension storage; passwords are bcrypt-hashed, share codes are HMAC-hashed, URLs are limited to safe HTTP(S), and claims are single-use.

## Verification status at release preparation

Run of 2026-12-07 (details in [RELEASE_TESTING.md](./RELEASE_TESTING.md#recorded-automated-and-backend-results)):

- Unit/API suite: **PASS** — 117 tests (shared 23, extension 45, server 49).
- TypeScript checks: **PASS**.
- Production build: **PASS** — generated manifest reports `1.0.0`.
- Automated Chromium E2E: **PASS** — 7 tests; the two-context sharing scenario also passed (1). Not a substitute for real Chrome profile testing.
- Live development backend against `ram_guardian_dev`: **PASS** — migrations, health, auth, devices, transfers, workspaces, analytics, and maintenance exercised over HTTP.
- Live release scenarios (`npm run test:release-live`, real backend and `ram_guardian_dev`, two Chromium profiles): **PASS**, 22/22.
- Live release scenarios in installed **Google Chrome 158** (`npm run test:release-live:chrome`, two independent profiles): **PASS**, 22/22.
- Live PostgreSQL integration test (`ram_guardian_test`): **PASS**, run by the user with `scripts/run-live-postgres-test.ps1`.
- QR scanning with a phone camera: **NOT TESTED**. The QR image, landing page and extension handoff are tested.

## Known Chrome API limitations

- Chrome exposes no public extension API for universal JavaScript/process suspension. RAM Guardian does not claim it can freeze arbitrary pages.
- Page injection depends on optional host access and site/browser restrictions. Unsupported pages remain running under Chrome’s native background throttling.
- The automated E2E environments are isolated Chromium user-data directories, not two separately installed branded Chrome profiles.
