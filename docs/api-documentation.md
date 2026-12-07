# API documentation

Base URL: `http://localhost:4000/api` (HTTPS in production). JSON in and out.

**Authentication** — `Authorization: Bearer <token>` (extension) or the HTTP-only `rg_session` cookie (web). Tokens are returned by register/login and expire after `SESSION_TTL_DAYS`.

**Errors** — `{ "error": { "code": string, "message": string, "details"?: [...] } }`

| Status | Meaning |
| --- | --- |
| 400 `validation_error` / `bad_request` | Body, params or query failed Zod validation; malformed JSON |
| 401 `unauthenticated` / `invalid_credentials` | Missing/expired session; wrong email or password |
| 403 `forbidden` | Device not owned by the caller; limits reached |
| 404 `not_found` | Unknown resource **or** resource owned by someone else |
| 409 `email_taken` / `already_claimed` / `not_pending` | State conflicts |
| 410 `expired` / `revoked` | Transfer can no longer be used |
| 429 `rate_limited` | Too many requests |

**Pagination** — `?page=1&pageSize=20` (max 100). Response: `{ items, page, pageSize, total }`.

## Health

`GET /api/health` → `200 { status: "ok" }` or `503` when the database is unreachable.

## Auth

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ name, email, password }` (≥10 chars, letters + digits) | `201 { user, token, expiresAt }` + cookie |
| POST | `/auth/login` | `{ email, password }` | `200 { user, token, expiresAt }` + cookie |
| POST | `/auth/logout` | — | `204`, session deleted |
| GET | `/users/me` | — | `{ user }` |

Rate limit: 20 auth requests / 15 min / IP.

## Devices

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/devices` | `{ deviceName, profileLabel }` | `201 { device }` (or `200` when the same name+label already exists) |
| GET | `/devices` | — | `{ items: Device[] }` |
| DELETE | `/devices/:id` | — | `204` |

## Transfers

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/transfers` | `{ deviceId, expiresInMinutes: 5|15|60|360|1440, tabs: TabPayload[1..200] }` | `201 { transfer: { id, code, status, tabCount, expiresAt, … } }` — `code` is only returned here |
| GET | `/transfers` | — | paginated `TransferSummary` (sent and received) |
| POST | `/transfers/lookup` | `{ code }` | `{ preview: { id, senderName, senderDeviceName, expiresAt, tabs[] } }` |
| GET | `/transfers/:id` | — | `{ transfer }` (sender or receiver only) |
| POST | `/transfers/:id/claim` | `{ code, deviceId, tabIds[] }` | `{ claim: { id, tabs: [{ title, url, position }] } }` |
| DELETE | `/transfers/:id` | — | `204` revoke (sender only, pending only) |

`TabPayload`: `{ title, url (http/https only, no credentials, ≤2048), faviconUrl?, position, groupName?, groupColor?, pinned? }`.

Codes are 10 Crockford-base32 characters (`ABCDE-12345`); input is case-insensitive and `O/I/L` are mapped to `0/1/1`. Lookup + claim are limited to 10 / minute / user. Creating transfers: 20 / minute / user.

## Workspaces

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/workspaces` | `{ name, tabs: TabPayload[0..500] }` | `201 { workspace }` |
| GET | `/workspaces` | — | paginated `{ id, name, tabCount, createdAt, updatedAt }` |
| GET | `/workspaces/:id` | — | `{ workspace }` with ordered tabs |
| PUT | `/workspaces/:id` | `{ name, tabs }` | `{ workspace }` (tabs replaced atomically) |
| DELETE | `/workspaces/:id` | — | `204` |

## Analytics

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/analytics` | — | `{ summary: { eventsByType, transfers: { sent, received, pending, revoked, expired }, workspaces, devices } }` |
| GET | `/analytics/history` | `?days=1..365` (default 30) | `{ items: [{ day: 'YYYY-MM-DD', eventType, count }] }` |
| POST | `/analytics/events` | `{ events: [{ eventType, timestamp, metadata? }] (≤500) }` | `201 { accepted }` |

Metadata is limited to primitive counters and short strings; the extension never sends URLs or titles here.

## Receive page

`GET /receive#code=ABCDE-12345` — static page shown when a QR code is scanned. It reads the code from the URL fragment (never sent to the server) and tells the user where to enter it.

## Example (curl)

```bash
curl -s -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" -d '{"email":"you@example.com","password":"your password 1"}'
```
