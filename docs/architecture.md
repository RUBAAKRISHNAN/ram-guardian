# Architecture

## Overview

```
┌────────────────────────── Chrome profile A ───────────────────────────┐      ┌──────── Backend ────────┐
│ Popup · Side panel · Dashboard (React)                                │      │ Express REST API        │
│   │ chrome.runtime.sendMessage (typed Message union)                  │ HTTPS│  auth · devices         │
│   ▼                                                                   │◄────►│  transfers · workspaces │
│ Service worker: Engine (event-driven)                                 │      │  analytics              │
│   chrome.tabs.* events · chrome.alarms (1 min) · chrome.system.memory │      │ Drizzle ORM             │
│   chrome.scripting → page-side pause/resume (optional host access)    │      │ PostgreSQL              │
│   chrome.storage.local (rules, history) / .session (runtime)          │      └─────────▲───────────────┘
└───────────────────────────────────────────────────────────────────────┘                │
┌────────────────────────── Chrome profile B / other computer ─────────┐                │
│ Same extension, signed in → enters code / scans QR → previews → claims ├────────────────┘
└───────────────────────────────────────────────────────────────────────┘
```

Profiles are isolated: an extension in one profile cannot read another profile's tabs. The backend is the only bridge, and it only ever receives URLs the user explicitly chose to share or sync.

## Extension

| Folder | Responsibility |
| --- | --- |
| `background/` | Service worker. `engine.ts` (state machine + policies), `policy.ts` (pure protection/mode rules), `integrations.ts` (page-side functions), `storage.ts` (typed storage), `chromeAdapter.ts` (Chrome API boundary), `router.ts` (messages), `cloudSync.ts` (opt-in analytics upload) |
| `popup/`, `sidepanel/`, `dashboard/` | Entry points |
| `tab-manager/`, `share-center/`, `workspaces/`, `analytics/`, `settings/` | Screens |
| `components/` | Design system (`ui.tsx`: Button, Input, Select, Toggle, Checkbox, Card, Badge, Dialog, ConfirmDialog, Dropdown, Tooltip, Empty/Error/Loading states; `Toast.tsx`) |
| `hooks/`, `services/`, `stores/`, `utils/`, `types/` | Data access, API client, workspace store, pure helpers, types |

### Background activity engine

The engine is the single writer of tab state. UI pages read a `Snapshot` and send commands.

**States** — `ACTIVE`, `AUTO_MANAGED`, `PROTECTED`, `PAUSED`, `RESUMING`, `UNSUPPORTED`.

```
            activate                 idle ≥ threshold & eligible
 ACTIVE ◄──────────────── any ───────────────────────────────►  inject pause
   ▲                                                         ┌─────────────┐
   │ resume done                                             │ media paused│──► PAUSED
 RESUMING ◄── activate ── PAUSED                             │ nothing     │──► AUTO_MANAGED (native throttling)
                                                             │ no access   │──► AUTO_MANAGED (native throttling only)
                                                             │ inject error│──► UNSUPPORTED (left running)
                                                             └─────────────┘
 protected by rule / pinned / audible ──► PROTECTED      chrome://, Web Store, PDF ──► UNSUPPORTED
 idle ≥ unload delay, unprotected, autoUnload on ──► chrome.tabs.discard ──► UNLOADED (reloads when opened)
```

**Unloading** (`engine.unloadIdle`) is the only action that frees memory. It runs only when the user enabled `autoUnload`:
on each tick for tabs idle longer than `unloadAfterMinutes × MODE_MULTIPLIER`, and for all idle tabs on Optimize Now /
Gaming Mode. It skips any tab with a protection reason, `autoDiscardable === false`, and download pages while downloads run.

**Protection order** (`policy.protectionReason`): active → discarded → unsupported URL → audible (never overridable) → user tab rule → protected website → explicit “allow” → pinned default. Protection is re-evaluated from fresh `chrome.tabs.get` + storage **immediately before** every action. Manual pause of a protected tab throws `ProtectionError`; the UI asks for confirmation and retries with `overrideProtection` (pinned / user rules only — audio never).

**Scheduling** — no polling loops. `chrome.alarms` fires `rg-tick` every minute: sample memory (every 5 min in Gaming Mode), compute effective mode, sweep eligible tabs once. Tab events (`onActivated`, `onUpdated`, `onRemoved`, `onReplaced`) update state immediately.

**Restart safety** — every piece of state is in storage; `Engine` keeps none in memory except a promise queue that serializes mutations. A new worker continues seamlessly (tested). On browser restart, tab ids change; `reconcileOnStartup(true)` re-attaches per-tab rules by URL and drops the rest.

**Modes** — inactivity threshold × multiplier: NORMAL ×2, BALANCED ×1, AGGRESSIVE ×½ (also pauses media in iframes), EMERGENCY ×¼ (plus a pressure notification and an optional, confirmed “Unload” action). With *Escalate with memory pressure*, the effective mode is `max(selected, pressure-derived)` using configurable thresholds.

**Gaming Mode** — sweeps all eligible inactive tabs immediately, uses a 1-minute threshold, and reduces the engine's own work (memory sampling every 5 minutes). It makes no FPS or GPU promises.

### Storage

| Area | Key | Content |
| --- | --- | --- |
| local | `settings` | `Settings` (merged with defaults on read) |
| local | `tabRules` | `{ [tabId]: { rule: 'protected' | 'allow', url, createdAt } }` |
| local | `domainRules` | `{ [pattern]: { pattern, createdAt } }` (stored separately from tab rules) |
| local | `events` | last 500 engine events |
| local | `memory` | last 1440 one-minute samples (24 h) |
| local | `daily` | per-day counters and memory avg/max, 90 days |
| local | `workspaces`, `auth` | local workspaces; session token + device id |
| session | `runtime` | per-tab `{ lastActiveAt, state, reason, actions, managedAt, managedUrl }` |

## Backend

`src/config` (Zod-validated env) → `src/database` (schema, client, migrator) → `src/services` (business logic, all authorization in queries) → `src/controllers` → `src/routes` → `src/app.ts` (helmet, CORS allow-list, JSON limit, cookie parser, request logger, rate limits, error handler). `createApp(db, config)` is driver-agnostic: node-postgres in production, PGlite in tests.

## Sharing flow

1. Sender selects tabs (single tab, window, tab group or workspace) → confirms the exact URL list.
2. `POST /api/transfers` stores tabs and an HMAC-SHA256 of a 50-bit random code; returns the code once.
3. Extension shows code + QR (`<server>/receive#code=…`; the fragment never reaches server logs).
4. Receiver signs in, enters code → `POST /api/transfers/lookup` → preview.
5. Receiver picks tabs and confirms → `POST /api/transfers/:id/claim` (atomic single-use) → extension re-validates URLs and opens them.
6. Sender's page polls status while open; when claimed, **Share & Sleep** offers to pause the originals (never close/discard).
