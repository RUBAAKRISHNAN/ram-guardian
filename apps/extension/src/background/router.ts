import type { Message, MessageResponse } from '../types';
import { ProtectionError, type Engine } from './engine';
import type { ShareSleepWatcher } from './shareSleep';

/** Handles messages from extension pages. Only messages from this extension are accepted. */
export async function handleMessage(engine: Engine, msg: Message, shareSleep: ShareSleepWatcher): Promise<MessageResponse> {
  try {
    switch (msg.type) {
      case 'getSnapshot':
        return { ok: true, data: await engine.snapshot() };
      case 'setTabRule':
        await engine.setTabRule(msg.tabIds, msg.rule);
        return { ok: true, data: null };
      case 'setDomainRule':
        await engine.setDomainRule(msg.pattern, msg.protect);
        return { ok: true, data: null };
      case 'pauseTabs':
        return { ok: true, data: await engine.pauseTabs(msg.tabIds, msg.overrideProtection ?? false) };
      case 'resumeTabs':
        return { ok: true, data: await engine.resumeTabs(msg.tabIds) };
      case 'optimizeNow':
        return { ok: true, data: await engine.optimizeNow() };
      case 'setGamingMode':
        return { ok: true, data: await engine.setGamingMode(msg.enabled) };
      case 'updateSettings':
        return { ok: true, data: await engine.updateSettings(msg.patch) };
      case 'unloadTabs':
        return { ok: true, data: await engine.unloadTabs(msg.tabIds, msg.confirmed) };
      case 'closeTabs':
        return { ok: true, data: await engine.closeTabs(msg.tabIds, msg.confirmed) };
      case 'focusTab':
        await engine.focusTab(msg.tabId);
        return { ok: true, data: null };
      case 'trackShareTransfer':
        await shareSleep.track(msg.transfer);
        return { ok: true, data: null };
      case 'manageShareOriginals': {
        const offer = await shareSleep.getOffer(msg.transferId);
        if (!offer) throw new Error('Share & Sleep offer is no longer available');
        const results = await engine.manageShareOriginals(offer.sourceTabIds);
        await shareSleep.complete(msg.transferId, 'managed');
        return { ok: true, data: results };
      }
      case 'dismissShareOffer':
        await shareSleep.complete(msg.transferId, 'dismissed');
        return { ok: true, data: null };
      case 'hostAccessChanged':
        await engine.resetNativeOnly();
        return { ok: true, data: null };
      default:
        return { ok: false, error: 'Unknown message' };
    }
  } catch (err) {
    if (err instanceof ProtectionError) return { ok: false, error: err.message, needsConfirmation: true };
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
