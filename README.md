# RAM Guardian

**Optimize Your Browser. Control Your Tabs. Share Your Workspace.**

RAM Guardian is a Chrome (Manifest V3) extension plus an optional Node.js backend that:

- reduces unnecessary background activity in inactive tabs **without unloading them** (no `chrome.tabs.discard()` in automatic management),
- gives you full control with **Never Pause This Tab / This Website** protection,
- shows **real** system memory measurements (`chrome.system.memory`),
- detects duplicate tabs, saves and restores **workspaces**,
- sends tabs **between Chrome profiles, Google accounts and computers** with a one-time code or QR code,
- has a one-click **Gaming Mode** and an **Analytics** dashboard.

Everything local works with no server. Cloud features (sharing, workspace sync, cloud analytics) need the backend and an account.

## What "pausing" really means

Chrome extensions cannot freeze a page's JavaScript; no public API supports it, and RAM Guardian does not pretend otherwise. The engine is capability-based:

| What it does | How |
| --- | --- |
| Relies on Chrome's native background throttling for every hidden tab | Built into Chrome; reported as **Auto-managed** |
| Pauses HTML5 `<video>`/`<audio>` still playing in hidden tabs and resumes exactly those when you return | `chrome.scripting.executeScript` (needs optional website access) — reported as **Paused** |
| Lets cooperative sites pause their own work | Dispatches `ramguardian:pause` / `ramguardian:resume` on `window` |
| Leaves pages it cannot manage running | Reported as **Unsupported** with the reason |

Unloading (discarding) tabs exists only as an explicit, confirmed manual action (e.g. in Emergency mode). See [docs/architecture.md](docs/architecture.md).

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

1. Create a database and user:

   ```bash
   psql -U postgres -c "CREATE USER ram_guardian WITH PASSWORD 'change-me';" -c "CREATE DATABASE ram_guardian OWNER ram_guardian;"
   ```

2. Configure: copy `apps/server/.env.example` to `apps/server/.env` and set `DATABASE_URL` and `SHARE_CODE_PEPPER`.
3. Apply migrations and start:

   ```bash
   npm run db:migrate
   ```

   ```bash
   npm run dev:server
   ```

The API listens on `http://localhost:4000`. In the extension, **Settings → Sharing preferences → Server URL** points at it (default `http://localhost:4000`). Sign in from **Share Center** or **Settings** in every profile you want to share between.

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

## Production build

```bash
npm run build
```

- Extension: `apps/extension/dist` — zip its contents for the Chrome Web Store ([docs/chrome-web-store.md](docs/chrome-web-store.md)).
- Server: `apps/server/dist/server.js` (+ `dist/database/migrate.js`). Run `node dist/database/migrate.js` then `npm start -w @ram-guardian/server` with `NODE_ENV=production`, behind HTTPS. Deployment checklist: [docs/security.md](docs/security.md#deployment-checklist).

## Documentation

- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
- [Security](docs/security.md)
- [Testing](docs/testing.md)
- [Chrome Web Store preparation](docs/chrome-web-store.md)
