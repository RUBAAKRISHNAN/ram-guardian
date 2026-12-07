# RAM Guardian

A Chrome extension that keeps the browser fast when you have lots of tabs open. It frees memory from idle tabs, lets you
keep any tab awake, and sends tabs between Chrome profiles and computers with a one-time code or QR code.

![Dashboard](docs/screenshots/dashboard.png)

## Highlights

- **Measured memory saving:** 8 heavy tabs in Google Chrome 158 went from **1235 MB to 462 MB** of private memory
  (**−63%**), measured from Windows process counters. Tabs stay open and reload when clicked.
- **Adapts to memory pressure:** idle tabs are unloaded sooner as system memory fills up (Normal → Emergency modes).
- **User control:** per-tab **Keep awake**, protected websites, pinned and audio tabs never touched; nothing is ever closed.
- **Cross-device tab sharing:** one-time codes stored only as peppered hashes, single use, expiring, rate-limited,
  with a QR handoff that keeps the code out of server logs.
- **Workspaces, duplicate finder, analytics** and a side panel.
- **Tested:** 121 unit tests, Playwright end-to-end tests, and 22 release scenarios run in real Google Chrome across
  two profiles (service-worker restarts, server offline, expired and reused codes).

**Live API:** <https://ram-guardian-api.onrender.com/api/health> (Render + Neon; the free instance sleeps when idle).

| Tab Manager | Popup | First run |
| --- | --- | --- |
| ![Tab Manager](docs/screenshots/tab-manager.png) | ![Popup](docs/screenshots/popup.png) | ![Welcome](docs/screenshots/welcome.png) |

## Try it (no build needed)

1. Download `ram-guardian-extension-1.0.0.zip` from the [latest release](https://github.com/RUBAAKRISHNAN/ram-guardian/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and pick the unzipped folder.
3. Pin RAM Guardian from the puzzle-piece menu. The welcome screen explains the rest.

The build talks to the live API, so accounts and tab sharing work straight away.

## Tech stack

| Part | Technology |
| --- | --- |
| Extension | Chrome Manifest V3, React 18, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express, Zod, Drizzle ORM, PostgreSQL, bcrypt |
| Shared | One package of types and validation used by both sides |
| Testing | Vitest (with an in-memory PostgreSQL), Playwright, scripted real-Chrome release runs |
| Deployment | Render (API) and Neon (PostgreSQL) |

Everything local works with no server. Cloud features (sharing, workspace sync, cloud analytics) need the backend and an account.

## What "pausing" really means

Chrome extensions cannot freeze a page's JavaScript; no public API supports it, and RAM Guardian does not pretend otherwise. The engine is capability-based:

| What it does | How |
| --- | --- |
| Relies on Chrome's native background throttling for every hidden tab | Built into Chrome; reported as **Auto-managed** |
| Pauses HTML5 `<video>`/`<audio>` still playing in hidden tabs and resumes exactly those when you return | `chrome.scripting.executeScript` (needs optional website access) — reported as **Paused** |
| Lets cooperative sites pause their own work | Dispatches `ramguardian:pause` / `ramguardian:resume` on `window` |
| Leaves pages it cannot manage running | Reported as **Unsupported** with the reason |

Pausing saves CPU and battery, **not memory**: a paused page keeps its memory. Only unloading frees it
(`chrome.tabs.discard`, the same mechanism as Chrome's Memory Saver). Unloading is **off by default** and happens only
after you turn on **Unload idle tabs** (popup or Settings → Automation). When on:

- idle tabs are unloaded after 30 minutes by default (10 min – 2 h configurable), sooner under memory pressure
  (Aggressive ×½, Emergency ×¼);
- **Optimize Now** and **Gaming Mode** unload every idle tab immediately;
- the active tab, pinned tabs, tabs playing audio, protected tabs/websites, tabs Chrome marks non-discardable and
  browser pages are never unloaded; no tab is ever closed.

You can also unload selected tabs by hand in the Tab Manager. See [docs/architecture.md](docs/architecture.md).

## Repository layout

```
apps/extension   React + Vite + CRXJS Manifest V3 extension (popup, side panel, dashboard, service worker)
apps/server      Express + Drizzle + PostgreSQL REST API
packages/shared  Shared TypeScript types and Zod validation (URL safety, share codes, payloads)
docs/            Architecture, database, API, security, testing, Chrome Web Store docs
scripts/         Icon generation
```

## Requirements

- Node.js 20+ (tested on 22.17) and npm 10+
- Chrome 116+
- PostgreSQL 14+ (only for the backend)

## Install

```bash
npm install
```

## Run the extension (local features)

```bash
npm run build -w @ram-guardian/shared
```

```bash
npm run build -w @ram-guardian/extension
```

Then open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and pick `apps/extension/dist`.

For development with hot reload: `npm run dev:extension`, then load `apps/extension/dist` the same way.

Optional: open **Settings → Permissions & privacy → Website access → Grant** to let RAM Guardian pause media in idle tabs. Without it, tabs rely on Chrome's native throttling only.

## Run the backend (cloud features)

1. Create a dedicated, non-superuser development role and database (`ram_guardian_dev`). Keep it separate from the integration-test database (`ram_guardian_test`) and from any other project's database:

   ```bash
   psql -U postgres -c "CREATE ROLE ram_guardian_dev_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'choose-a-strong-password';" -c "CREATE DATABASE ram_guardian_dev OWNER ram_guardian_dev_user;" -c "REVOKE CONNECT, TEMPORARY ON DATABASE ram_guardian_dev FROM PUBLIC;"
   ```

2. Configure: copy `apps/server/.env.example` to `apps/server/.env` and set `DATABASE_URL` (pointing at `ram_guardian_dev`) and `SHARE_CODE_PEPPER` (generate it; the command is in the example file). `.env` is gitignored; never commit it.
3. Apply migrations and start:

   ```bash
   npm run db:migrate
   ```

   ```bash
   npm run dev:server
   ```

The API listens on `http://localhost:4000` (override with `PORT`). `GET /api/health` returns `503` when the database is unreachable. In the extension, **Settings → Sharing preferences → Server URL** points at it (default `http://localhost:4000`). Localhost access is declared for the default server; for a remote HTTPS server, save its URL and use **Grant server access**. Sign in from **Share Center** or **Settings** in every profile you want to share between.

The QR opens a receiving page that validates the code format and offers a link into RAM Guardian. The extension then verifies the transfer with the server, shows a preview, and requires explicit confirmation before opening selected tabs. If the link cannot open the extension, enter the displayed code manually.

## Tests

```bash
npm test
```

Runs Vitest for `packages/shared`, the extension engine/utilities, and the backend (Supertest against a migrated in-memory PostgreSQL via PGlite).

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

Builds the extension and drives the real extension in Chromium with Playwright. Details: [docs/testing.md](docs/testing.md).

The cross-profile integration test launches two isolated Chromium user-data contexts and a reachable PGlite-backed API:

```bash
npm run test:e2e:sharing
```

These are simulated profiles, not two independently installed Chrome profiles. For a live PostgreSQL integration test, use a dedicated database with `test` in its name and set `RAM_GUARDIAN_TEST_DATABASE_URL`:

```powershell
$env:RAM_GUARDIAN_TEST_DATABASE_URL = "postgres://user:password@localhost:5432/ram_guardian_test"
npm run test:integration:postgres
```

Run the isolated-browser sharing and live PostgreSQL integration checks together with:

```bash
npm run test:integration
```

Release scenarios against the real development backend and the `ram_guardian_dev` database (two Chromium profiles; covers sign-in, protection, workspaces, transfers, QR, Share & Sleep, worker restart, backend down/up and offline):

```bash
npm run test:release-live
```

To run the same scenarios in the installed Google Chrome (two independent profiles) instead of Playwright's Chromium:

```bash
npm run test:release-live:chrome
```

The PostgreSQL test requires `RAM_GUARDIAN_TEST_DATABASE_URL`. Without it, Vitest reports that test as skipped and no real-database verification has occurred.

## Production build

```bash
npm run build
```

- Extension: `apps/extension/dist` — zip its contents for the Chrome Web Store ([docs/chrome-web-store.md](docs/chrome-web-store.md)). A plain build defaults to the local development API (`http://localhost:4000`). For a release, set the production API origin at build time; it must be HTTPS and replaces the localhost host permission:

  ```powershell
  $env:VITE_DEFAULT_SERVER_URL = "https://api.your-domain.example"; npm run build
  ```
- Server: `apps/server/dist/server.js` (+ `dist/database/migrate.js`). Run `node dist/database/migrate.js` then `npm start -w @ram-guardian/server` with `NODE_ENV=production`, behind HTTPS. Deployment checklist: [docs/security.md](docs/security.md#deployment-checklist). Step-by-step hosting on Neon (PostgreSQL) and Render: [docs/deployment.md](docs/deployment.md).

## Documentation

- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
- [Security](docs/security.md)
- [Testing](docs/testing.md)
- [Chrome Web Store preparation](docs/chrome-web-store.md)
