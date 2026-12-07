import { domainMatches, hostnameOf, type OptimizationMode } from '@ram-guardian/shared';
import type { DomainRule, ProtectionReason, Settings, TabRule } from '../types';

/** The subset of chrome.tabs.Tab the policy needs. */
export interface PolicyTab {
  id?: number;
  url?: string;
  pendingUrl?: string;
  active: boolean;
  pinned: boolean;
  audible?: boolean;
  discarded?: boolean;
  lastAccessed?: number;
}

const MODE_ORDER: OptimizationMode[] = ['NORMAL', 'BALANCED', 'AGGRESSIVE', 'EMERGENCY'];

/** Inactivity threshold scaling per mode. NORMAL waits longer, EMERGENCY acts sooner. */
export const MODE_MULTIPLIER: Record<OptimizationMode, number> = {
  NORMAL: 2,
  BALANCED: 1,
  AGGRESSIVE: 0.5,
  EMERGENCY: 0.25,
};

export const MODE_DESCRIPTIONS: Record<OptimizationMode, string> = {
  NORMAL: 'Minimal management: only long-idle tabs, after twice the inactivity threshold.',
  BALANCED: 'Manages eligible tabs once they pass the inactivity threshold.',
  AGGRESSIVE: 'Acts at half the threshold and also pauses media inside embedded frames.',
  EMERGENCY: 'Acts quickly and suggests optional memory-saving actions you can approve.',
};

/** Web stores and browser pages block extension scripts entirely. */
const BLOCKED_HOSTS = ['chromewebstore.google.com', 'chrome.google.com'];

export function modeRank(mode: OptimizationMode): number {
  return MODE_ORDER.indexOf(mode);
}

export function maxMode(a: OptimizationMode, b: OptimizationMode): OptimizationMode {
  return modeRank(a) >= modeRank(b) ? a : b;
}

/** Mode derived from memory pressure alone. */
export function pressureMode(utilization: number | null, settings: Settings): OptimizationMode {
  if (utilization === null) return 'NORMAL';
  const t = settings.memoryThresholds;
  if (utilization >= t.emergency) return 'EMERGENCY';
  if (utilization >= t.aggressive) return 'AGGRESSIVE';
  if (utilization >= t.balanced) return 'BALANCED';
  return 'NORMAL';
}

export function effectiveMode(settings: Settings, utilization: number | null): OptimizationMode {
  if (!settings.autoEscalate) return settings.mode;
  return maxMode(settings.mode, pressureMode(utilization, settings));
}

export function inactivityThresholdMs(settings: Settings, mode: OptimizationMode): number {
  const minutes = settings.gamingMode ? 1 : Math.max(1, settings.inactivityMinutes * MODE_MULTIPLIER[mode]);
  return minutes * 60_000;
}

/** Idle time before an unprotected tab is unloaded. Scales with the mode, so memory pressure unloads sooner. */
export function unloadThresholdMs(settings: Settings, mode: OptimizationMode): number {
  return Math.max(1, settings.unloadAfterMinutes * MODE_MULTIPLIER[mode]) * 60_000;
}

export function idleMs(tab: PolicyTab, lastActiveAt: number | undefined, now: number): number {
  if (tab.active) return 0;
  const since = lastActiveAt ?? tab.lastAccessed ?? now;
  return Math.max(0, now - since);
}

export function isScriptableUrl(url: string | undefined): boolean {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (BLOCKED_HOSTS.includes(parsed.hostname)) return false;
  // Chrome's built-in PDF viewer cannot be scripted.
  if (parsed.pathname.toLowerCase().endsWith('.pdf')) return false;
  return true;
}

export function matchDomainRule(url: string | undefined, rules: Record<string, DomainRule>): string | null {
  const host = hostnameOf(url);
  if (!host) return null;
  for (const pattern of Object.keys(rules)) if (domainMatches(pattern, host)) return pattern;
  return null;
}

export interface ProtectionContext {
  settings: Settings;
  tabRule: TabRule | undefined;
  domainRules: Record<string, DomainRule>;
}

/**
 * Decides why a tab must not be automatically managed, in priority order.
 * Returns null when the tab is eligible.
 */
export function protectionReason(tab: PolicyTab, ctx: ProtectionContext): ProtectionReason {
  if (tab.active) return 'active';
  if (tab.discarded) return 'discarded';
  const url = tab.url || tab.pendingUrl;
  if (!isScriptableUrl(url)) return 'unsupported-scheme';
  // Audio is never interrupted, even if the user opted the tab in.
  if (tab.audible && ctx.settings.protectAudible) return 'audible';
  if (ctx.tabRule?.rule === 'protected') return 'user-tab';
  if (matchDomainRule(url, ctx.domainRules)) return 'user-domain';
  if (ctx.tabRule?.rule === 'allow') return null;
  if (tab.pinned && ctx.settings.protectPinned) return 'pinned';
  return null;
}

export function describeProtection(reason: ProtectionReason): string {
  switch (reason) {
    case 'active':
      return 'Active tab';
    case 'user-tab':
      return 'Never pause this tab';
    case 'user-domain':
      return 'Protected website';
    case 'pinned':
      return 'Pinned tabs are protected';
    case 'audible':
      return 'Playing audio';
    case 'unsupported-scheme':
      return 'Browser or restricted page — extensions cannot manage it';
    case 'discarded':
      return 'Unloaded — memory freed; reloads when you open it';
    default:
      return '';
  }
}
