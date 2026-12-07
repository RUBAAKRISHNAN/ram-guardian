import type {
  AnalyticsHistoryPoint,
  AnalyticsSummary,
  AuthResponse,
  ClaimResult,
  CreatedTransfer,
  Device,
  OptimizationEventInput,
  Paginated,
  PublicUser,
  TabPayload,
  TransferPreview,
  TransferSummary,
  Workspace,
  WorkspaceListItem,
} from '@ram-guardian/shared';
import { DEFAULT_SETTINGS, type AuthState, type Settings } from '../types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function serverUrl(): Promise<string> {
  const { settings } = (await chrome.storage.local.get('settings')) as { settings?: Settings };
  return (settings?.serverUrl || DEFAULT_SETTINGS.serverUrl).replace(/\/+$/, '');
}

export async function getAuth(): Promise<AuthState | null> {
  const { auth } = (await chrome.storage.local.get('auth')) as { auth?: AuthState };
  if (!auth) return null;
  if (new Date(auth.expiresAt).getTime() <= Date.now()) {
    await chrome.storage.local.remove('auth');
    return null;
  }
  return auth;
}

export async function setAuth(auth: AuthState | null): Promise<void> {
  if (auth) await chrome.storage.local.set({ auth });
  else await chrome.storage.local.remove('auth');
}

/** `token` overrides the stored session, for calls made during sign-in before the session is saved. */
async function request<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.token) {
    headers.Authorization = `Bearer ${init.token}`;
  } else if (init.auth !== false) {
    const auth = await getAuth();
    if (!auth) throw new ApiError('Sign in to use cloud features', 401, 'unauthenticated');
    headers.Authorization = `Bearer ${auth.token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${await serverUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'omit',
    });
  } catch {
    throw new ApiError('Cannot reach the RAM Guardian server. Local features keep working.', 0, 'offline');
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as {
    error?: { code: string; message: string; details?: Array<{ path?: string; message?: string }> };
  } | null;
  if (!res.ok) {
    if (res.status === 401) await setAuth(null);
    // Validation errors carry the specific reason (e.g. "Password must contain letters and numbers") in details.
    const detail = json?.error?.details?.find((d) => d.message)?.message;
    throw new ApiError(detail ?? json?.error?.message ?? `Request failed (${res.status})`, res.status, json?.error?.code ?? 'error');
  }
  return json as T;
}

export const api = {
  health: () => request<{ status: string }>('/api/health', { auth: false }),

  register: (name: string, email: string, password: string) =>
    request<AuthResponse>('/api/auth/register', { method: 'POST', body: { name, email, password }, auth: false }),
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: PublicUser }>('/api/users/me'),

  registerDevice: (deviceName: string, profileLabel: string, token?: string) =>
    request<{ device: Device }>('/api/devices', { method: 'POST', body: { deviceName, profileLabel }, token }),
  listDevices: () => request<{ items: Device[] }>('/api/devices'),
  deleteDevice: (id: string) => request<void>(`/api/devices/${id}`, { method: 'DELETE' }),

  createTransfer: (deviceId: string, expiresInMinutes: number, tabs: TabPayload[]) =>
    request<{ transfer: CreatedTransfer }>('/api/transfers', { method: 'POST', body: { deviceId, expiresInMinutes, tabs } }),
  listTransfers: (page = 1) => request<Paginated<TransferSummary>>(`/api/transfers?page=${page}&pageSize=20`),
  getTransfer: (id: string) => request<{ transfer: TransferSummary }>(`/api/transfers/${id}`),
  lookupTransfer: (code: string) => request<{ preview: TransferPreview }>('/api/transfers/lookup', { method: 'POST', body: { code } }),
  claimTransfer: (id: string, code: string, deviceId: string, tabIds: string[]) =>
    request<{ claim: ClaimResult }>(`/api/transfers/${id}/claim`, { method: 'POST', body: { code, deviceId, tabIds } }),
  revokeTransfer: (id: string) => request<void>(`/api/transfers/${id}`, { method: 'DELETE' }),

  listWorkspaces: (page = 1) => request<Paginated<WorkspaceListItem>>(`/api/workspaces?page=${page}&pageSize=100`),
  getWorkspace: (id: string) => request<{ workspace: Workspace }>(`/api/workspaces/${id}`),
  createWorkspace: (name: string, tabs: TabPayload[]) =>
    request<{ workspace: Workspace }>('/api/workspaces', { method: 'POST', body: { name, tabs } }),
  updateWorkspace: (id: string, name: string, tabs: TabPayload[]) =>
    request<{ workspace: Workspace }>(`/api/workspaces/${id}`, { method: 'PUT', body: { name, tabs } }),
  deleteWorkspace: (id: string) => request<void>(`/api/workspaces/${id}`, { method: 'DELETE' }),

  analytics: () => request<{ summary: AnalyticsSummary }>('/api/analytics'),
  analyticsHistory: (days = 30) => request<{ items: AnalyticsHistoryPoint[] }>(`/api/analytics/history?days=${days}`),
  uploadEvents: (events: OptimizationEventInput[]) =>
    request<{ accepted: number }>('/api/analytics/events', { method: 'POST', body: { events } }),
};
