import type { Message } from '../types';
import { chromeBrowser, chromeLocal, chromeSession } from './chromeAdapter';
import { uploadCloudAnalytics } from './cloudSync';
import { Engine } from './engine';
import { handleMessage } from './router';
import { Store } from './storage';

const TICK_ALARM = 'rg-tick';
const CLOUD_ALARM = 'rg-cloud';

const store = new Store(chromeLocal, chromeSession);
const engine = new Engine(store, chromeBrowser);

function logError(context: string) {
  return (err: unknown) => console.error(`[RAM Guardian] ${context}:`, err instanceof Error ? err.message : err);
}

async function ensureAlarms(): Promise<void> {
  if (!(await chrome.alarms.get(TICK_ALARM))) await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1, delayInMinutes: 1 });
  if (!(await chrome.alarms.get(CLOUD_ALARM))) await chrome.alarms.create(CLOUD_ALARM, { periodInMinutes: 60, delayInMinutes: 5 });
}

// Listeners are registered synchronously at top level so Chrome can wake the worker for them.
chrome.runtime.onInstalled.addListener(() => {
  ensureAlarms()
    .then(() => engine.reconcileOnStartup(false))
    .then(() => engine.sampleMemory())
    .catch(logError('install'));
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarms().then(() => engine.reconcileOnStartup(true)).catch(logError('startup'));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TICK_ALARM) engine.tick().catch(logError('tick'));
  if (alarm.name === CLOUD_ALARM) uploadCloudAnalytics(store).catch(logError('cloud analytics'));
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  engine.onActivated(tabId, windowId).catch(logError('activated'));
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url || change.audible !== undefined || change.discarded !== undefined) {
    engine.onUpdated(tabId, change).catch(logError('updated'));
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  engine.onRemoved(tabId).catch(logError('removed'));
});

chrome.tabs.onReplaced.addListener((added, removed) => {
  engine.onReplaced(added, removed).catch(logError('replaced'));
});

chrome.permissions.onAdded.addListener(() => {
  engine.resetNativeOnly().catch(logError('permissions'));
});

chrome.notifications.onClicked.addListener((id) => {
  if (id === 'rg-pressure') {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html#/') }).catch(logError('notification'));
    chrome.notifications.clear(id);
  }
});

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  handleMessage(engine, msg).then(sendResponse);
  return true; // async response
});

// The worker may have been restarted without onStartup/onInstalled: make sure alarms exist.
ensureAlarms().catch(logError('alarms'));
