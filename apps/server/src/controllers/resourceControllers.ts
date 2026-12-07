import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import { valid } from '../middleware/validate.js';
import type {
  claimTransferSchema,
  createTransferSchema,
  deviceSchema,
  historyQuerySchema,
  idParamSchema,
  lookupTransferSchema,
  optimizationEventBatchSchema,
  paginationSchema,
  workspaceSchema,
} from '../schemas/index.js';
import type { AnalyticsService } from '../services/analyticsService.js';
import type { DeviceService } from '../services/deviceService.js';
import type { TransferService } from '../services/transferService.js';
import type { WorkspaceService } from '../services/workspaceService.js';

type Id = { params: typeof idParamSchema };

export function deviceController(devices: DeviceService) {
  return {
    async register(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof deviceSchema }>(res);
      const { device, created } = await devices.register(currentUser(res).id, body);
      res.status(created ? 201 : 200).json({ device });
    },
    async list(_req: Request, res: Response) {
      res.json({ items: await devices.list(currentUser(res).id) });
    },
    async remove(_req: Request, res: Response) {
      await devices.remove(currentUser(res).id, valid<Id>(res).params.id);
      res.status(204).end();
    },
  };
}

export function transferController(transfers: TransferService) {
  return {
    async create(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof createTransferSchema }>(res);
      res.status(201).json({ transfer: await transfers.create(currentUser(res).id, body) });
    },
    async list(_req: Request, res: Response) {
      const { query } = valid<{ query: typeof paginationSchema }>(res);
      res.json(await transfers.list(currentUser(res).id, query.page, query.pageSize));
    },
    async get(_req: Request, res: Response) {
      res.json({ transfer: await transfers.get(currentUser(res).id, valid<Id>(res).params.id) });
    },
    async lookup(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof lookupTransferSchema }>(res);
      res.json({ preview: await transfers.preview(body.code) });
    },
    async claim(_req: Request, res: Response) {
      const { params, body } = valid<{ params: typeof idParamSchema; body: typeof claimTransferSchema }>(res);
      res.json({ claim: await transfers.claim(currentUser(res).id, params.id, body) });
    },
    async revoke(_req: Request, res: Response) {
      await transfers.revoke(currentUser(res).id, valid<Id>(res).params.id);
      res.status(204).end();
    },
  };
}

export function workspaceController(workspaces: WorkspaceService) {
  return {
    async create(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof workspaceSchema }>(res);
      res.status(201).json({ workspace: await workspaces.create(currentUser(res).id, body) });
    },
    async list(_req: Request, res: Response) {
      const { query } = valid<{ query: typeof paginationSchema }>(res);
      res.json(await workspaces.list(currentUser(res).id, query.page, query.pageSize));
    },
    async get(_req: Request, res: Response) {
      res.json({ workspace: await workspaces.get(currentUser(res).id, valid<Id>(res).params.id) });
    },
    async update(_req: Request, res: Response) {
      const { params, body } = valid<{ params: typeof idParamSchema; body: typeof workspaceSchema }>(res);
      res.json({ workspace: await workspaces.update(currentUser(res).id, params.id, body) });
    },
    async remove(_req: Request, res: Response) {
      await workspaces.remove(currentUser(res).id, valid<Id>(res).params.id);
      res.status(204).end();
    },
  };
}

export function analyticsController(analytics: AnalyticsService) {
  return {
    async summary(_req: Request, res: Response) {
      res.json({ summary: await analytics.summary(currentUser(res).id) });
    },
    async history(_req: Request, res: Response) {
      const { query } = valid<{ query: typeof historyQuerySchema }>(res);
      res.json({ items: await analytics.history(currentUser(res).id, query.days) });
    },
    async record(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof optimizationEventBatchSchema }>(res);
      res.status(201).json({ accepted: await analytics.record(currentUser(res).id, body.events) });
    },
  };
}
