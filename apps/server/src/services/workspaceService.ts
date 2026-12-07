import type { Paginated, Workspace, WorkspaceInput, WorkspaceListItem } from '@ram-guardian/shared';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import type { Transaction } from '../database/client.js';
import { workspaces, workspaceTabs } from '../database/schema.js';
import { forbidden, notFound } from '../utils/httpError.js';
import type { ServiceContext } from './context.js';

export const MAX_WORKSPACES_PER_USER = 200;

type WorkspaceRow = typeof workspaces.$inferSelect;
type TabRow = typeof workspaceTabs.$inferSelect;

function toWorkspace(w: WorkspaceRow, tabs: TabRow[]): Workspace {
  return {
    id: w.id,
    name: w.name,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
    tabs: tabs.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      faviconUrl: t.faviconUrl,
      position: t.position,
      groupName: t.groupName,
      groupColor: t.groupColor,
      pinned: t.pinned,
    })),
  };
}

export class WorkspaceService {
  constructor(private readonly ctx: ServiceContext) {}

  private async insertTabs(tx: Transaction, workspaceId: string, tabs: WorkspaceInput['tabs']): Promise<void> {
    if (!tabs.length) return;
    await tx.insert(workspaceTabs).values(
      tabs.map((t, i) => ({
        workspaceId,
        title: t.title,
        url: t.url,
        faviconUrl: t.faviconUrl ?? null,
        position: i,
        groupName: t.groupName ?? null,
        groupColor: t.groupColor ?? null,
        pinned: t.pinned ?? false,
      })),
    );
  }

  async create(userId: string, input: WorkspaceInput): Promise<Workspace> {
    const [existing] = await this.ctx.db.select({ n: count() }).from(workspaces).where(eq(workspaces.userId, userId));
    if (Number(existing?.n ?? 0) >= MAX_WORKSPACES_PER_USER) throw forbidden('Workspace limit reached');
    const id = await this.ctx.db.transaction(async (tx) => {
      const [ws] = await tx.insert(workspaces).values({ userId, name: input.name }).returning();
      await this.insertTabs(tx as unknown as Transaction, ws!.id, input.tabs);
      return ws!.id;
    });
    return this.get(userId, id);
  }

  async list(userId: string, page: number, pageSize: number): Promise<Paginated<WorkspaceListItem>> {
    const [rows, [total]] = await Promise.all([
      this.ctx.db
        .select({ w: workspaces, tabCount: count(workspaceTabs.id) })
        .from(workspaces)
        .leftJoin(workspaceTabs, eq(workspaceTabs.workspaceId, workspaces.id))
        .where(eq(workspaces.userId, userId))
        .groupBy(workspaces.id)
        .orderBy(desc(workspaces.updatedAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.ctx.db.select({ n: count() }).from(workspaces).where(eq(workspaces.userId, userId)),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.w.id,
        name: r.w.name,
        tabCount: Number(r.tabCount),
        createdAt: r.w.createdAt.toISOString(),
        updatedAt: r.w.updatedAt.toISOString(),
      })),
      page,
      pageSize,
      total: Number(total?.n ?? 0),
    };
  }

  /** Ownership is part of the query: another user's workspace is indistinguishable from a missing one. */
  async get(userId: string, id: string): Promise<Workspace> {
    const [ws] = await this.ctx.db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.userId, userId)))
      .limit(1);
    if (!ws) throw notFound('Workspace not found');
    const tabs = await this.ctx.db.select().from(workspaceTabs).where(eq(workspaceTabs.workspaceId, id)).orderBy(asc(workspaceTabs.position));
    return toWorkspace(ws, tabs);
  }

  /** Replaces name and tabs atomically. */
  async update(userId: string, id: string, input: WorkspaceInput): Promise<Workspace> {
    await this.ctx.db.transaction(async (tx) => {
      const [ws] = await tx
        .update(workspaces)
        .set({ name: input.name, updatedAt: new Date() })
        .where(and(eq(workspaces.id, id), eq(workspaces.userId, userId)))
        .returning();
      if (!ws) throw notFound('Workspace not found');
      await tx.delete(workspaceTabs).where(eq(workspaceTabs.workspaceId, id));
      await this.insertTabs(tx as unknown as Transaction, id, input.tabs);
    });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.ctx.db
      .delete(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.userId, userId)))
      .returning({ id: workspaces.id });
    if (!deleted.length) throw notFound('Workspace not found');
  }
}
