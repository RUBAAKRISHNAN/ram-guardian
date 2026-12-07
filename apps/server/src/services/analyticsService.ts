import type { AnalyticsHistoryPoint, AnalyticsSummary, OptimizationEventInput, OptimizationEventType } from '@ram-guardian/shared';
import { and, count, eq, gte, or, sql } from 'drizzle-orm';
import { devices, optimizationEvents, transferSessions, workspaces } from '../database/schema.js';
import type { ServiceContext } from './context.js';

export class AnalyticsService {
  constructor(private readonly ctx: ServiceContext) {}

  /** Stores aggregate optimization events uploaded by the extension (opt-in, no URLs). */
  async record(userId: string, events: OptimizationEventInput[]): Promise<number> {
    if (!events.length) return 0;
    const rows = await this.ctx.db
      .insert(optimizationEvents)
      .values(events.map((e) => ({ userId, eventType: e.eventType, timestamp: new Date(e.timestamp), metadata: e.metadata })))
      .returning({ id: optimizationEvents.id });
    return rows.length;
  }

  async summary(userId: string): Promise<AnalyticsSummary> {
    const now = new Date();
    const [byType, transfers, [ws], [dev]] = await Promise.all([
      this.ctx.db
        .select({ type: optimizationEvents.eventType, n: count() })
        .from(optimizationEvents)
        .where(eq(optimizationEvents.userId, userId))
        .groupBy(optimizationEvents.eventType),
      this.ctx.db
        .select({
          senderUserId: transferSessions.senderUserId,
          receiverUserId: transferSessions.receiverUserId,
          status: transferSessions.status,
          expiresAt: transferSessions.expiresAt,
        })
        .from(transferSessions)
        .where(or(eq(transferSessions.senderUserId, userId), eq(transferSessions.receiverUserId, userId))),
      this.ctx.db.select({ n: count() }).from(workspaces).where(eq(workspaces.userId, userId)),
      this.ctx.db.select({ n: count() }).from(devices).where(eq(devices.userId, userId)),
    ]);
    const eventsByType: AnalyticsSummary['eventsByType'] = {};
    for (const r of byType) eventsByType[r.type as OptimizationEventType] = Number(r.n);
    const t = { sent: 0, received: 0, pending: 0, revoked: 0, expired: 0 };
    for (const r of transfers) {
      if (r.senderUserId === userId) t.sent += 1;
      if (r.receiverUserId === userId && r.status === 'claimed') t.received += 1;
      if (r.senderUserId !== userId) continue;
      const status = r.status === 'pending' && r.expiresAt <= now ? 'expired' : r.status;
      if (status === 'pending') t.pending += 1;
      if (status === 'revoked') t.revoked += 1;
      if (status === 'expired') t.expired += 1;
    }
    return { eventsByType, transfers: t, workspaces: Number(ws?.n ?? 0), devices: Number(dev?.n ?? 0) };
  }

  async history(userId: string, days: number): Promise<AnalyticsHistoryPoint[]> {
    const since = new Date(Date.now() - days * 86_400_000);
    const day = sql<string>`to_char(date_trunc('day', ${optimizationEvents.timestamp} at time zone 'UTC'), 'YYYY-MM-DD')`;
    const rows = await this.ctx.db
      .select({ day, eventType: optimizationEvents.eventType, n: count() })
      .from(optimizationEvents)
      .where(and(eq(optimizationEvents.userId, userId), gte(optimizationEvents.timestamp, since)))
      .groupBy(day, optimizationEvents.eventType)
      .orderBy(day);
    return rows.map((r) => ({ day: r.day, eventType: r.eventType as OptimizationEventType, count: Number(r.n) }));
  }
}
