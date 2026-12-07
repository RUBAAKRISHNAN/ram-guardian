import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

/**
 * Manifest V3. Permissions are kept to what the core features need:
 * - tabs / tabGroups: read titles and URLs to list, protect, share and save tabs
 * - storage / alarms: persist rules and run event-driven scheduling (no polling loops)
 * - system.memory: real RAM measurements
 * - scripting: inject the pause/resume integration into tabs the user granted access to
 * - sidePanel / notifications: UI surfaces
 * The host permission covers the default backend: localhost for local builds, or the HTTPS origin given
 * in VITE_DEFAULT_SERVER_URL for a release build (then localhost is not requested). The dashboard entry and built
 * assets are web-accessible only to allow an explicit QR deep link back into the extension.
 * Other website access and downloads are optional and requested at runtime.
 */
/** Release builds bake in their API origin; anything but HTTPS is refused so a store build never targets localhost over HTTP. */
function releaseServerOrigin(): string | null {
  const raw = process.env.VITE_DEFAULT_SERVER_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`VITE_DEFAULT_SERVER_URL is not a valid URL: ${raw}`);
  }
  if (url.protocol !== 'https:') throw new Error('VITE_DEFAULT_SERVER_URL must use https://');
  return url.origin;
}
const releaseOrigin = releaseServerOrigin();

export default defineManifest({
  manifest_version: 3,
  name: 'RAM Guardian',
  short_name: 'RAM Guardian',
  description: 'Optimize your browser. Control your tabs. Share your workspace.',
  version: pkg.version,
  minimum_chrome_version: '116',
  icons: {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  },
  action: {
    default_title: 'RAM Guardian',
    default_popup: 'src/popup/index.html',
    default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' },
  },
  side_panel: { default_path: 'src/sidepanel/index.html' },
  options_page: 'src/dashboard/index.html',
  web_accessible_resources: [
    {
      resources: ['src/dashboard/index.html', 'assets/*'],
      matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
    },
  ],
  background: { service_worker: 'src/background/index.ts', type: 'module' },
  permissions: ['tabs', 'tabGroups', 'storage', 'alarms', 'system.memory', 'scripting', 'sidePanel', 'notifications'],
  host_permissions: [releaseOrigin ? `${releaseOrigin}/*` : 'http://localhost/*'],
  optional_permissions: ['downloads'],
  optional_host_permissions: ['http://*/*', 'https://*/*'],
});
