# Chrome Web Store preparation

## Build the package

```bash
npm run build
```

Zip the **contents** of `apps/extension/dist` (manifest.json at the zip root) with the packaging script. Do not use
PowerShell's `Compress-Archive`: it writes `\` path separators that break the zip outside Windows.

```powershell
npm run package:extension
```

Before building for the store:

1. Build with the production API origin (v1.0.0: `https://ram-guardian-api.onrender.com`): `$env:VITE_DEFAULT_SERVER_URL = "https://api.your-domain.example"; npm run build`. The build refuses non-HTTPS values, makes this the default **Server URL**, and declares host access for that origin instead of `http://localhost/*`. Confirm `apps/extension/dist/manifest.json` has no localhost host permission.
2. Bump `version` in `apps/extension/package.json` (the manifest reads it).
3. After the first upload, copy the assigned extension id into the server's `CORS_ORIGINS=chrome-extension://<id>`.

## Listing

- **Name:** RAM Guardian
- **Summary (≤132 chars):** Reduce background activity in idle tabs, protect the tabs you care about, and share tabs between Chrome profiles and devices.
- **Category:** Productivity
- **Icons:** `apps/extension/public/icons/icon-128.png` (regenerate with `npm run icons`).
- **Screenshots (1280×800):** Dashboard, Tab Manager, Share Center (code + QR), Workspaces, Analytics.

### Description (draft)

RAM Guardian helps you keep a busy browser responsive without losing your place.

- Inactive tabs stay loaded. RAM Guardian works with Chrome's built-in background throttling and, if you allow website access, pauses video and audio that keep playing in tabs you are not using — then resumes them when you return.
- You are in control: never pause a tab or a whole website, protect pinned and audio tabs, or opt individual tabs in.
- See real system memory use, trends and what the extension actually did.
- Find duplicate tabs and close extras with one confirmation.
- Save windows as workspaces and reopen them later.
- Send tabs to another Chrome profile, Google account or computer with a one-time code or QR code.
- Gaming Mode: one click to quiet idle tabs.

RAM Guardian cannot freeze websites' code (no browser extension can) and does not unload tabs unless you ask it to.

## Privacy practices tab

**Single purpose:** Manage browser tab resource usage and move tabs between the user's browser profiles and devices.

**Permission justifications**

| Permission | Justification |
| --- | --- |
| tabs | Read tab titles and URLs to show, protect, share and save the user's tabs. |
| tabGroups | Save and restore tab groups in workspaces and share whole groups. |
| storage | Store the user's protection rules, settings, local history and workspaces. |
| alarms | Run the once-per-minute inactivity check without background polling. |
| system.memory | Display real system memory usage and adapt the optimization mode. |
| scripting | Pause and resume media in idle tabs the user granted access to. |
| sidePanel | Provide the tab manager in Chrome's side panel. |
| notifications | Warn about high memory pressure. |
| Optional host permissions (http/https) | Requested only when the user enables media pausing; used to inject the pause/resume function into idle tabs. |
| Optional downloads | Requested only if the user enables download awareness. |

**Data usage disclosures**

- Collected only when the user uses cloud features: email address and name (account), the specific tab URLs/titles the user chooses to share or sync, and optional aggregate usage counters.
- Not sold, not used for advertising or credit-worthiness, not transferred to third parties beyond hosting.
- Browsing history is never uploaded automatically.

**Remote code:** none. All code ships in the package; the only injected function is bundled with the extension.

## Privacy policy (outline to publish at a public URL)

1. What is stored locally and how to clear it (Settings → Clear local data; uninstall removes everything).
2. What is sent to the server and when (account, shared/synced URLs, optional counters).
3. Retention: shared URLs deleted on revoke or 7 days after a transfer ends; sessions expire after 7 days.
4. Account deletion and data export contact.
5. Security measures (see docs/security.md).

## Pre-submission checklist

- [ ] `npm test` and `npm run test:e2e` pass.
- [ ] Manual check on a clean profile: install → grant website access → pause/resume media → protect site → share between two profiles → restore workspace.
- [ ] Production `serverUrl` set, server deployed over HTTPS with `CORS_ORIGINS` set.
- [ ] Privacy policy URL live.
- [ ] Screenshots captured from the production build.
