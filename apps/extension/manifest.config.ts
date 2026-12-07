import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

/**
 * Manifest V3. Permissions are kept to what the core features need:
 * - tabs / tabGroups: read titles and URLs to list, protect, share and save tabs
 * - storage / alarms: persist rules and run event-driven scheduling (no polling loops)
 * - system.memory: real RAM measurements
 * - scripting: inject the pause/resume integration into tabs the user granted access to
 * - sidePanel / notifications: UI surfaces
 * Website access (<all_urls>) and downloads are optional and requested at runtime.
 */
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
  background: { service_worker: 'src/background/index.ts', type: 'module' },
  permissions: ['tabs', 'tabGroups', 'storage', 'alarms', 'system.memory', 'scripting', 'sidePanel', 'notifications'],
  optional_permissions: ['downloads'],
  optional_host_permissions: ['http://*/*', 'https://*/*'],
});
