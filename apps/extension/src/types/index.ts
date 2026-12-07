import type { OptimizationEventType, OptimizationMode, TabState } from '@ram-guardian/shared';

export type { OptimizationEventType, OptimizationMode, TabState };

export const INACTIVITY_PRESETS = [2, 5, 10, 15, 30] as const;
export const UNLOAD_PRESETS = [10, 30, 60, 120] as const;

export interface MemoryThresholds {
  /** Utilization (%) at which the effective mode escalates to at least BALANCED. */
  balanced: number;
  aggressive: number;
  emergency: number;
}

export interface Settings {
  autoManage: boolean;
  /** Minutes a tab must be inactive before automatic management applies (before mode scaling). */
  inactivityMinutes: number;
  mode: OptimizationMode;
  /** Escalate the effective mode when system memory crosses the thresholds below. */
  autoEscalate: boolean;
  memoryThresholds: MemoryThresholds;
  protectPinned: boolean;
  protectAudible: boolean;
  gamingMode: boolean;
  /**
   * Unload (discard) idle, unprotected tabs to free their memory. Off by default: turning it on is the
   * user's standing confirmation. Unloaded tabs stay in the tab strip and reload when clicked.
   */
  autoUnload: boolean;
  /** Minutes idle before a tab is unloaded (before mode scaling). */
  unloadAfterMinutes: number;
  /** Notify when memory reaches the emergency threshold. */
  pressureNotifications: boolean;
  serverUrl: string;
  defaultShareExpiryMinutes: number;
  /** Offer to manage original tabs after a successful transfer ("Share & Sleep"). */
  offerShareAndSleep: boolean;
  /** Upload aggregate optimization counters (never URLs) when signed in. Off by default. */
  cloudAnalytics: boolean;
  /** Sync workspaces to the backend when signed in. */
  cloudWorkspaces: boolean;
  profileLabel: string;
}

export const DEFAULT_SETTINGS: Settings = {
  autoManage: true,
  inactivityMinutes: 10,
  mode: 'BALANCED',
  autoEscalate: true,
  memoryThresholds: { balanced: 60, aggressive: 78, emergency: 90 },
  protectPinned: true,
  protectAudible: true,
  gamingMode: false,
  autoUnload: false,
  unloadAfterMinutes: 30,
  pressureNotifications: true,
  // Local builds talk to the development API. Release builds set VITE_DEFAULT_SERVER_URL (HTTPS, checked in manifest.config.ts).
  serverUrl: import.meta.env.VITE_DEFAULT_SERVER_URL || 'http://localhost:4000',
  defaultShareExpiryMinutes: 15,
  offerShareAndSleep: true,
  cloudAnalytics: false,
  cloudWorkspaces: false,
  profileLabel: 'Default profile',
};

/** Per-tab user rule. `allow` explicitly opts a tab into management (e.g. a pinned tab). */
export type TabRuleValue = 'protected' | 'allow';

export interface TabRule {
  rule: TabRuleValue;
  /** URL at the time the rule was set; used to re-attach rules after a browser restart. */
  url: string;
  createdAt: number;
}

export interface DomainRule {
  pattern: string;
  createdAt: number;
}

/** Runtime bookkeeping per tab. Lives in chrome.storage.session so it survives service worker restarts. */
export interface TabRuntime {
  lastActiveAt: number;
  state: TabState;
  reason: string;
  /** Actions actually applied and verified inside the page (e.g. "media:2"). */
  actions: string[];
  managedAt: number | null;
  /** URL the management was applied to; a navigation invalidates it. */
  managedUrl: string | null;
}

export type ProtectionReason =
  | 'active'
  | 'user-tab'
  | 'user-domain'
  | 'pinned'
  | 'audible'
  | 'unsupported-scheme'
  | 'discarded'
  | null;

export interface TabView {
  id: number;
  windowId: number;
  index: number;
  groupId: number;
  title: string;
  url: string;
  favIconUrl: string | null;
  active: boolean;
  pinned: boolean;
  audible: boolean;
  discarded: boolean;
  state: TabState;
  reason: string;
  idleMs: number;
  lastActiveAt: number;
  rule: TabRuleValue | null;
  domainProtected: boolean;
  actions: string[];
}

export interface MemorySample {
  t: number;
  capacity: number;
  available: number;
  /** 0-100 */
  utilization: number;
}

export interface EngineEvent {
  id: string;
  type: OptimizationEventType;
  t: number;
  message: string;
  tabId?: number;
  meta?: Record<string, string | number | boolean>;
}

export type DailyCounters = Partial<Record<OptimizationEventType, number>> & {
  memoryAvg?: number;
  memoryMax?: number;
  memorySamples?: number;
  tabsMax?: number;
};

export interface LocalWorkspace {
  id: string;
  name: string;
  tabs: Array<{
    title: string;
    url: string;
    faviconUrl: string | null;
    position: number;
    groupName: string | null;
    groupColor: string | null;
    pinned: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
  /** Server id when synced. */
  remoteId: string | null;
}

export interface AuthState {
  token: string;
  expiresAt: string;
  user: { id: string; name: string; email: string };
  deviceId: string | null;
}

export interface ShareSleepTransfer {
  id: string;
  sourceTabIds: number[];
  expiresAt: string;
  offerSleep: boolean;
  status: 'waiting' | 'offer' | 'received' | 'managed' | 'dismissed' | 'expired' | 'revoked';
}

export interface Snapshot {
  tabs: TabView[];
  settings: Settings;
  effectiveMode: OptimizationMode;
  memory: MemorySample | null;
  hostAccess: boolean;
  counts: { total: number; active: number; managed: number; paused: number; protected: number; unsupported: number; unloaded: number };
}

export interface ManageResult {
  tabId: number;
  state: TabState;
  reason: string;
}

export type Message =
  | { type: 'getSnapshot' }
  | { type: 'setTabRule'; tabIds: number[]; rule: TabRuleValue | null }
  | { type: 'setDomainRule'; pattern: string; protect: boolean }
  | { type: 'pauseTabs'; tabIds: number[]; overrideProtection?: boolean }
  | { type: 'resumeTabs'; tabIds: number[] }
  | { type: 'optimizeNow' }
  | { type: 'setGamingMode'; enabled: boolean }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  | { type: 'unloadTabs'; tabIds: number[]; confirmed: boolean }
  | { type: 'closeTabs'; tabIds: number[]; confirmed: boolean }
  | { type: 'focusTab'; tabId: number }
  | { type: 'trackShareTransfer'; transfer: Omit<ShareSleepTransfer, 'status'> }
  | { type: 'manageShareOriginals'; transferId: string }
  | { type: 'dismissShareOffer'; transferId: string }
  | { type: 'hostAccessChanged' };

export type MessageResponse<T = unknown> = { ok: true; data: T } | { ok: false; error: string; needsConfirmation?: boolean };
