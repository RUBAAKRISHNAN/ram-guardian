/** Lifecycle state of a tab as reported by the background activity engine. */
export const TAB_STATES = [
  'ACTIVE',
  'AUTO_MANAGED',
  'PROTECTED',
  'PAUSED',
  'RESUMING',
  'UNSUPPORTED',
  'UNLOADED',
] as const;
export type TabState = (typeof TAB_STATES)[number];

export const OPTIMIZATION_MODES = ['NORMAL', 'BALANCED', 'AGGRESSIVE', 'EMERGENCY'] as const;
export type OptimizationMode = (typeof OPTIMIZATION_MODES)[number];

export const TRANSFER_STATUSES = ['pending', 'claimed', 'revoked', 'expired'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const OPTIMIZATION_EVENT_TYPES = [
  'tab_paused',
  'tab_resumed',
  'tab_auto_managed',
  'tab_unsupported',
  'manual_pause',
  'manual_resume',
  'gaming_mode_on',
  'gaming_mode_off',
  'mode_changed',
  'memory_pressure',
  'optimize_now',
  'tabs_unloaded',
  'duplicates_closed',
  'transfer_sent',
  'transfer_received',
  'workspace_restored',
] as const;
export type OptimizationEventType = (typeof OPTIMIZATION_EVENT_TYPES)[number];

/** A tab that the user chose to share or save. Only these fields ever leave the browser. */
export interface TabPayload {
  title: string;
  url: string;
  faviconUrl?: string | null;
  position: number;
  groupName?: string | null;
  groupColor?: string | null;
  pinned?: boolean;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface AuthResponse {
  user: PublicUser;
  /** Opaque session token for the extension (also delivered as an HTTP-only cookie). */
  token: string;
  expiresAt: string;
}

export interface Device {
  id: string;
  deviceName: string;
  profileLabel: string;
  lastSeen: string;
}

export interface TransferSummary {
  id: string;
  status: TransferStatus;
  direction: 'sent' | 'received';
  tabCount: number;
  senderDeviceName: string | null;
  receiverDeviceName: string | null;
  expiresAt: string;
  createdAt: string;
  claimedAt: string | null;
}

export interface CreatedTransfer extends TransferSummary {
  /** Plain sharing code. Returned exactly once, at creation time; only its hash is stored. */
  code: string;
}

export interface TransferPreview {
  id: string;
  senderName: string;
  senderDeviceName: string | null;
  expiresAt: string;
  tabs: Array<{ id: string; title: string; url: string; faviconUrl: string | null; position: number }>;
}

export interface ClaimResult {
  id: string;
  tabs: Array<{ title: string; url: string; position: number }>;
}

export interface WorkspaceTab extends TabPayload {
  id?: string;
}

export interface Workspace {
  id: string;
  name: string;
  tabs: WorkspaceTab[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceListItem {
  id: string;
  name: string;
  tabCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsSummary {
  eventsByType: Partial<Record<OptimizationEventType, number>>;
  transfers: { sent: number; received: number; pending: number; revoked: number; expired: number };
  workspaces: number;
  devices: number;
}

export interface AnalyticsHistoryPoint {
  day: string;
  eventType: OptimizationEventType;
  count: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
