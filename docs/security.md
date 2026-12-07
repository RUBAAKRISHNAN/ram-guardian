# Security and privacy

## Principles

1. **Local by default.** Browsing activity, events, memory samples and workspaces stay in `chrome.storage` unless the user turns on a cloud feature.
2. **Explicit uploads only.** Sharing shows the exact URL list and asks for confirmation before anything is sent. Workspace sync and cloud analytics are separate opt-ins (both off by default).
3. **Never shared:** cookies, sign-in state, tokens, form data, page state. Only titles, http(s) URLs, favicons, order and tab-group names.
4. **Explicit opens.** Received URLs are re-validated in the extension and opened only after the receiver confirms.

## Extension permissions

| Permission | Why | Required |
| --- | --- | --- |
| `tabs`, `tabGroups` | list titles/URLs, protect, share, save groups | yes |
| `storage`, `alarms` | rules, history; event-driven scheduling | yes |
| `system.memory` | real RAM measurements | yes |
| `scripting` | inject the pause/resume function into managed tabs | yes (inert without host access) |
| `sidePanel`, `notifications` | UI surfaces, pressure notification | yes |
| `http://*/*`, `https://*/*` | pause media in idle tabs | **optional**, requested from Settings |
| `downloads` | extra care while downloads run | **optional** |

`chrome.processes` is only available on Chrome's dev channel and is not requested.

## Authentication

- Passwords: bcrypt (cost 12 by default), min 10 chars with letters and digits. Unknown emails are compared against a dummy hash so timing does not reveal accounts; the error message is identical.
- Sessions: 256-bit random opaque tokens; only SHA-256 stored; expire after `SESSION_TTL_DAYS` (default 7); deleted on logout; invalidated server-side.
- Web: `rg_session` cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production, scoped to `/api`.
- Extension: bearer token in `chrome.storage.local` (cleared on logout, on 401, and on expiry). Short TTL instead of long-lived refresh tokens.

## Sharing codes

- 10 symbols from a 32-symbol alphabet via `crypto.randomInt` (50 bits, uniform).
- Stored as `HMAC-SHA256(SHARE_CODE_PEPPER, code)`; a database leak alone cannot test codes.
- Expire (5 min – 24 h), single use (atomic conditional update), revocable by the sender.
- Lookup/claim rate-limited to 10 / minute / user; global limit 300 / minute / IP.
- Never logged: the request logger records method, path (no query), status and duration only; the generic logger redacts keys like `code`, `token`, `password`. QR codes put the code in the URL fragment, which browsers do not send to servers.

## Authorization

- Every query filters by the authenticated user id. Resources owned by others return **404** (no existence oracle).
- Client-supplied device ids are verified to belong to the caller (`403` otherwise).
- Transfer details are visible only to sender and receiver; only the sender can revoke.

## Input validation

All bodies, params and queries are Zod-validated (`packages/shared/src/validation`). URLs must be absolute `http:`/`https:`, ≤2048 chars, no embedded credentials, no whitespace/control characters — `javascript:`, `data:`, `file:`, `chrome:`, `blob:` and others are rejected. Unsafe favicons are dropped. JSON bodies are capped at 1 MB.

## Data minimization

Shared tab URLs are deleted immediately on revoke and 7 days after a transfer finishes; abandoned transfers are expired automatically. Cloud analytics contain event types and numeric counters only.

## HTTP hardening

`helmet` defaults (CSP, HSTS, frame-ancestors, no-sniff…), `x-powered-by` disabled, CORS allow-list (`CORS_ORIGINS`), `ALLOW_ANY_EXTENSION_ORIGIN` refused when `NODE_ENV=production`.

## Deployment checklist

- [ ] Serve the API over HTTPS only (TLS at a reverse proxy; set `TRUST_PROXY=true`).
- [ ] `NODE_ENV=production`, `BCRYPT_ROUNDS=12+`.
- [ ] Generate a unique `SHARE_CODE_PEPPER` (≥32 random chars) and keep it in a secret store.
- [ ] `CORS_ORIGINS=chrome-extension://<published-extension-id>`; `ALLOW_ANY_EXTENSION_ORIGIN=false`.
- [ ] Database user with least privilege; backups enabled; TLS to the database.
- [ ] Run `node dist/database/migrate.js` on deploy.
- [ ] Rate limiting enabled; if running several instances, place a shared rate-limit store (e.g. Redis) in front — the bundled limiter is in-memory per instance.
- [ ] Point the extension's default `serverUrl` at the production HTTPS origin before publishing.

## Known limitations

- Rate limits are per process (in-memory).
- The extension token lives in `chrome.storage.local`, readable by the extension only; a compromised profile can read it until it expires.
