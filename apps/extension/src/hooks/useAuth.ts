import { useCallback } from 'react';
import { api, ApiError, setAuth } from '../services/api';
import type { AuthState, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { useStorageValue } from './useStorage';

function deviceName(): string {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Device';
  return `Chrome on ${os}`;
}

/**
 * Registers this profile's device with the new session token before saving the session, so the UI never shows
 * "signed in" while device registration is still in flight (closing the page then would leave no device).
 * If registration fails the session is still saved without a device; ensureDevice() retries later.
 */
async function completeSignIn(res: Awaited<ReturnType<typeof api.login>>): Promise<void> {
  const session = { token: res.token, expiresAt: res.expiresAt, user: res.user };
  const { settings } = (await chrome.storage.local.get('settings')) as { settings?: Settings };
  try {
    const { device } = await api.registerDevice(deviceName(), settings?.profileLabel ?? DEFAULT_SETTINGS.profileLabel, res.token);
    await setAuth({ ...session, deviceId: device.id });
  } catch (err) {
    // A rejected token is not a session worth keeping; anything else (offline, server error) is recoverable.
    if (!(err instanceof ApiError && err.status === 401)) await setAuth({ ...session, deviceId: null });
    throw err;
  }
}

export function useAuth() {
  const auth = useStorageValue<AuthState | null>('auth', null);

  const login = useCallback(async (email: string, password: string) => {
    await completeSignIn(await api.login(email, password));
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    await completeSignIn(await api.register(name, email, password));
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      await setAuth(null);
    }
  }, []);

  /** Ensures this profile has a registered device (e.g. after the device was removed elsewhere). */
  const ensureDevice = useCallback(async (): Promise<string> => {
    if (!auth) throw new Error('Sign in first');
    if (auth.deviceId) return auth.deviceId;
    const { settings } = (await chrome.storage.local.get('settings')) as { settings?: Settings };
    const { device } = await api.registerDevice(deviceName(), settings?.profileLabel ?? DEFAULT_SETTINGS.profileLabel);
    await setAuth({ ...auth, deviceId: device.id });
    return device.id;
  }, [auth]);

  return { auth, loading: auth === undefined, login, register, logout, ensureDevice };
}
