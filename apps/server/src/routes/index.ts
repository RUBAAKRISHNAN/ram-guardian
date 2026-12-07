import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { analyticsController, deviceController, transferController, workspaceController } from '../controllers/resourceControllers.js';
import { asyncHandler as h, requireAuth } from '../middleware/auth.js';
import type { createLimiters } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  claimTransferSchema,
  createTransferSchema,
  deviceSchema,
  historyQuerySchema,
  idParamSchema,
  loginSchema,
  lookupTransferSchema,
  optimizationEventBatchSchema,
  paginationSchema,
  registerSchema,
  workspaceSchema,
} from '../schemas/index.js';
import type { Services } from '../app.js';

export function apiRouter(services: Services, limiters: ReturnType<typeof createLimiters>, opts: { secureCookies: boolean }): Router {
  const r = Router();
  const auth = requireAuth(services.auth);
  const id = validate({ params: idParamSchema });

  const a = authController(services.auth, opts);
  r.post('/auth/register', limiters.auth, validate({ body: registerSchema }), h(a.register));
  r.post('/auth/login', limiters.auth, validate({ body: loginSchema }), h(a.login));
  r.post('/auth/logout', auth, h(a.logout));
  r.get('/users/me', auth, h(a.me));

  const d = deviceController(services.devices);
  r.post('/devices', auth, validate({ body: deviceSchema }), h(d.register));
  r.get('/devices', auth, h(d.list));
  r.delete('/devices/:id', auth, id, h(d.remove));

  const t = transferController(services.transfers);
  r.post('/transfers', auth, limiters.transferCreate, validate({ body: createTransferSchema }), h(t.create));
  r.get('/transfers', auth, validate({ query: paginationSchema }), h(t.list));
  // Registered before /transfers/:id so "lookup" is not parsed as an id.
  r.post('/transfers/lookup', auth, limiters.codeAttempts, validate({ body: lookupTransferSchema }), h(t.lookup));
  r.get('/transfers/:id', auth, id, h(t.get));
  r.post('/transfers/:id/claim', auth, limiters.codeAttempts, validate({ params: idParamSchema, body: claimTransferSchema }), h(t.claim));
  r.delete('/transfers/:id', auth, id, h(t.revoke));

  const w = workspaceController(services.workspaces);
  r.post('/workspaces', auth, validate({ body: workspaceSchema }), h(w.create));
  r.get('/workspaces', auth, validate({ query: paginationSchema }), h(w.list));
  r.get('/workspaces/:id', auth, id, h(w.get));
  r.put('/workspaces/:id', auth, validate({ params: idParamSchema, body: workspaceSchema }), h(w.update));
  r.delete('/workspaces/:id', auth, id, h(w.remove));

  const an = analyticsController(services.analytics);
  r.get('/analytics', auth, h(an.summary));
  r.get('/analytics/history', auth, validate({ query: historyQuerySchema }), h(an.history));
  r.post('/analytics/events', auth, validate({ body: optimizationEventBatchSchema }), h(an.record));

  return r;
}
