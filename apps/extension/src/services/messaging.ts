import type { Message, MessageResponse } from '../types';

export class BackgroundError extends Error {
  constructor(
    message: string,
    readonly needsConfirmation = false,
  ) {
    super(message);
    this.name = 'BackgroundError';
  }
}

/** Sends a typed message to the service worker and unwraps the response. */
export async function send<T>(msg: Message): Promise<T> {
  const res = (await chrome.runtime.sendMessage(msg)) as MessageResponse<T> | undefined;
  if (!res) throw new BackgroundError('Background service did not respond');
  if (!res.ok) throw new BackgroundError(res.error, res.needsConfirmation);
  return res.data;
}

export const HOST_ORIGINS = ['http://*/*', 'https://*/*'];

/** Must be called from a user gesture (click handler). */
export async function requestHostAccess(): Promise<boolean> {
  const granted = await chrome.permissions.request({ origins: HOST_ORIGINS });
  if (granted) await send({ type: 'hostAccessChanged' });
  return granted;
}

export function openDashboard(route = ''): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`src/dashboard/index.html#/${route}`) });
}
