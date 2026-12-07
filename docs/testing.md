# Testing

| Suite | Tool | Location | Command |
| --- | --- | --- | --- |
| Shared validation | Vitest | `packages/shared/src/**/*.test.ts` | `npm test -w @ram-guardian/shared` |
| Background engine, duplicates, analytics aggregation | Vitest | `apps/extension/src/**/*.test.ts` | `npm test -w @ram-guardian/extension` |
| REST API + database | Vitest + Supertest + PGlite | `apps/server/test/*.test.ts` | `npm test -w @ram-guardian/server` |
| Real extension in Chromium | Playwright | `apps/extension/e2e/*.spec.ts` | `npm run test:e2e` |
| Cross-profile transfer flow | Playwright + two isolated Chromium user-data directories + reachable PGlite-backed API | `apps/extension/e2e/sharing.spec.ts` | `npm run test:e2e:sharing` |
| Live PostgreSQL integration | Vitest + node-postgres + Drizzle migrations | `apps/server/test/live-postgres.integration.ts` | `RAM_GUARDIAN_TEST_DATABASE_URL=... npm run test:integration:postgres` |
| All integration checks | Playwright + optional live PostgreSQL | sharing E2E + live DB test | `npm run test:integration` |

`npm test` at the root builds the shared package and runs the three Vitest suites.

## How the engine is tested

`src/background/testUtils.ts` provides `MemoryArea` (a `chrome.storage` fake) and `FakeBrowser` (tabs, per-page media, permissions, memory and a controllable clock). The engine runs unmodified against them. Covered:

- **Activity tracking / idle time** — idle clock starts on deactivation; fallback to `tab.lastAccessed`.
- **Automatic management** — threshold respected, NORMAL ×2 scaling, `autoManage` off, no injection without website access, honest `AUTO_MANAGED` when nothing can be paused.
- **Protection** — pinned/audible defaults, Never Pause tab/website, override confirmation, audio never overridable, “allow” opt-in and reset, re-check right before acting, protecting a paused tab resumes it, rules reconciled on tab close.
- **Unsupported websites** — `chrome://`, Web Store, pages that reject injection (no retry loop).
- **Resume** — exactly the paused media resumes on activation; no resume after navigation.
- **Service worker restart** — a brand-new `Engine` continues from storage; tab rules re-attached by URL after browser restart.
- **Share & Sleep recovery** — a new watcher reads pending transfers from persistent storage, restores its alarm, and observes a later claim.
- **Memory & modes** — escalation and one-time notification, utilization math, Gaming Mode sweep.
- **Manual unload** — requires confirmation, skips protected tabs.

## How the backend is tested

`test/helpers.ts` creates an in-memory PostgreSQL (PGlite — real Postgres compiled to WASM), applies the same Drizzle migrations used in production, and builds the app with `createApp`. Covered:

- **Auth** — register/login/logout, hashing, duplicate email, weak passwords, identical errors for unknown email vs wrong password, cookie auth, malformed JSON.
- **Devices** — reuse on re-register, cross-user deletion blocked.
- **Sharing** — creation, code format and hash storage, invalid URLs, unsupported expirations, foreign device ids, unauthenticated access, invalid/unknown codes, preview, successful claim of a subset, duplicate claims, concurrent claims (exactly one wins), wrong code for a real id, rollback when no valid tab selected, expired and revoked transfers, unauthorized access (404), history + pagination, maintenance purge, rate limiting (11th attempt → 429).
- **Workspaces** — create (order, groups, pinned), list counts, edit (atomic replace), invalid input without partial writes, cross-user isolation, delete, restoration data round-trip, sharing a workspace via transfer.
- **Database** — all tables migrated + migrations journal, foreign keys, cascades and `SET NULL`, CHECK and UNIQUE constraints, transaction rollback, indexes.
- **Analytics** — batch upload, summary, daily history, invalid event types, CORS allow-list, health, receive page CSP.

## Cross-profile integration test

The sharing E2E starts an HTTP API backed by PGlite and launches two independent Playwright persistent Chromium contexts with separate temporary user-data directories. Each context signs up through the extension UI and registers its own device. The test selects actual local HTTP tabs, shares them, opens the QR landing page, follows its extension link, previews and confirms receipt, then verifies the resulting tabs and failure cases.

These are **simulated isolated browser profiles**, not two independently installed Chrome profiles. The test uses Chromium with the unpacked extension, not branded Chrome. A separate real-profile/manual test is still required for Chrome distribution, separate OS profiles/devices, and a production-deployed backend.

The sender's Share & Sleep panel is closed before receipt. The test waits for the service-worker alarm to observe the claim, verifies the offer appears later, and checks that a newly applied domain protection rule prevents management.

## Live PostgreSQL integration

Set `RAM_GUARDIAN_TEST_DATABASE_URL` to a disposable PostgreSQL test database whose database name contains `test` (for example `ram_guardian_test`). The runner refuses to migrate a database without `test` in its name. It applies the repository migrations and exercises connection/health, registration and login, device registration, transfer create/claim, workspace CRUD, analytics upload/read, foreign keys, constraints, and transaction rollback. PGlite remains the default fast test database.

The root `npm run test:integration` command runs both the isolated-browser sharing test and the live PostgreSQL test. If the PostgreSQL URL is unset, Vitest reports the live database test as skipped; that result is not evidence of PostgreSQL verification.

## Playwright

Builds `apps/extension/dist`, launches Chromium with `--load-extension`, serves local pages from an ephemeral HTTP server (no network needed) and checks: service worker + alarm, dashboard tab list, Never Pause This Tab persisting a rule, popup + real `chrome.system.memory` samples + Optimize Now, protected website normalization in Settings, saving a workspace and restoring it.

Not covered by automation: granting optional website access (Chrome shows a native prompt Playwright cannot accept), so media pausing inside real pages requires manual testing:

1. Settings → Website access → Grant.
2. Open a page with a muted looping `<video autoplay muted loop>`; switch to another tab.
3. Click **Optimize Now** → the tab shows **Paused · paused 1 media element**. Switch back → the video plays again.

Playwright does not verify Chrome's natural Manifest V3 service-worker suspension/restart cycle; the unit tests reconstruct the engine and watcher against persisted storage. Before release, manually terminate and restart the extension service worker in `chrome://extensions`, then verify a pending Share & Sleep transfer still reaches its offer after the receiver claims it.

## Latest results

See the phase report in the conversation / PR for the exact command output. Do not record results here without running the suites.
