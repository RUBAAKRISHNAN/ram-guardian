import { z } from 'zod';
import { OPTIMIZATION_EVENT_TYPES } from '../types/index.js';
import { isValidShareCode, canonicalizeShareCode } from './shareCode.js';
import { isSafeUrl, MAX_URL_LENGTH } from './url.js';

export const MAX_TABS_PER_TRANSFER = 200;
export const MAX_TABS_PER_WORKSPACE = 500;

export const safeUrlSchema = z
  .string()
  .max(MAX_URL_LENGTH)
  .refine(isSafeUrl, { message: 'Only http(s) URLs without credentials are allowed' });

/** Favicons are display-only; an unsafe favicon is dropped instead of failing the whole request. */
const faviconSchema = z
  .string()
  .max(MAX_URL_LENGTH)
  .nullish()
  .transform((v) => (v && isSafeUrl(v) ? v : null));

export const tabPayloadSchema = z.object({
  title: z.string().trim().max(500).default(''),
  url: safeUrlSchema,
  faviconUrl: faviconSchema,
  position: z.number().int().min(0).max(10_000),
  groupName: z.string().trim().max(100).nullish(),
  groupColor: z.string().trim().max(20).nullish(),
  pinned: z.boolean().optional(),
});

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .refine((p) => /[a-zA-Z]/.test(p) && /[0-9]/.test(p), 'Password must contain letters and numbers');

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const deviceSchema = z.object({
  deviceName: z.string().trim().min(1).max(100),
  profileLabel: z.string().trim().min(1).max(100),
});

export const shareCodeSchema = z
  .string()
  .max(32)
  .refine(isValidShareCode, 'Invalid sharing code')
  .transform(canonicalizeShareCode);

export const EXPIRATION_MINUTES = [5, 15, 60, 360, 1440] as const;

export const createTransferSchema = z.object({
  deviceId: z.string().uuid(),
  expiresInMinutes: z
    .number()
    .int()
    .refine((m) => (EXPIRATION_MINUTES as readonly number[]).includes(m), 'Unsupported expiration'),
  tabs: z.array(tabPayloadSchema).min(1).max(MAX_TABS_PER_TRANSFER),
});

export const lookupTransferSchema = z.object({ code: shareCodeSchema });

export const claimTransferSchema = z.object({
  code: shareCodeSchema,
  deviceId: z.string().uuid(),
  /** Subset of shared tab ids the receiver approved. */
  tabIds: z.array(z.string().uuid()).min(1).max(MAX_TABS_PER_TRANSFER),
});

export const workspaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  tabs: z.array(tabPayloadSchema).max(MAX_TABS_PER_WORKSPACE),
});

export const optimizationEventSchema = z.object({
  eventType: z.enum(OPTIMIZATION_EVENT_TYPES),
  timestamp: z.string().datetime(),
  /** Aggregate metadata only: counts, mode names. Never URLs or titles. */
  metadata: z.record(z.string(), z.union([z.string().max(100), z.number(), z.boolean()])).default({}),
});

export const optimizationEventBatchSchema = z.object({
  events: z.array(optimizationEventSchema).min(1).max(500),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Portable workspace export format (also used for import). */
export const workspaceExportSchema = z.object({
  format: z.literal('ram-guardian-workspaces'),
  version: z.literal(1),
  exportedAt: z.string(),
  workspaces: z.array(workspaceSchema).max(200),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type DeviceInput = z.infer<typeof deviceSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type ClaimTransferInput = z.infer<typeof claimTransferSchema>;
export type WorkspaceInput = z.infer<typeof workspaceSchema>;
export type OptimizationEventInput = z.infer<typeof optimizationEventSchema>;
export type WorkspaceExport = z.infer<typeof workspaceExportSchema>;
