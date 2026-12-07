import { z } from 'zod';

export {
  claimTransferSchema,
  createTransferSchema,
  deviceSchema,
  loginSchema,
  lookupTransferSchema,
  optimizationEventBatchSchema,
  paginationSchema,
  registerSchema,
  workspaceSchema,
} from '@ram-guardian/shared';

export const idParamSchema = z.object({ id: z.string().uuid() });

export const historyQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});
