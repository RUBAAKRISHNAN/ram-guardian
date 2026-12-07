import {
  isSafeUrl,
  type ClaimResult,
  type ClaimTransferInput,
  type CreatedTransfer,
  type CreateTransferInput,
  type Paginated,
  type TransferPreview,
  type TransferStatus,
  type TransferSummary,
} from '@ram-guardian/shared';
import { and, asc, count, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { devices, sharedTabs, transferSessions, users } from '../database/schema.js';
import { generateShareCode, hashShareCode } from '../utils/crypto.js';
import { badRequest, conflict, gone, notFound } from '../utils/httpError.js';
import type { ServiceContext } from './context.js';
import type { DeviceService } from './deviceService.js';

const senderDevice = alias(devices, 'sender_device');
const receiverDevice = alias(devices, 'receiver_device');

/** Tab URLs of finished transfers are deleted after this long; only counts remain for history. */
export const COMPLETED_RETENTION_MS = 7 * 86_400_000;

type TransferRow = typeof transferSessions.$inferSelect;

function effectiveStatus(row: Pick<TransferRow, 'status' | 'expiresAt'>, now = new Date()): TransferStatus {
  if (row.status === 'pending' && row.expiresAt <= now) return 'expired';
  return row.status as TransferStatus;
}

export class TransferService {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly deviceService: DeviceService,
  ) {}

  private hash(code: string): string {
    return hashShareCode(code, this.ctx.config.SHARE_CODE_PEPPER);
  }

  async create(userId: string, input: CreateTransferInput): Promise<CreatedTransfer> {
    const device = await this.deviceService.requireOwned(userId, input.deviceId);
    const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000);

    // Collisions of a 50-bit code are astronomically unlikely, but the unique index makes them safe: retry.
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateShareCode();
      try {
        const row = await this.ctx.db.transaction(async (tx) => {
          const [transfer] = await tx
            .insert(transferSessions)
            .values({
              senderUserId: userId,
              senderDeviceId: device.id,
              shareCodeHash: this.hash(code),
              tabCount: input.tabs.length,
              expiresAt,
            })
            .returning();
          await tx.insert(sharedTabs).values(
            input.tabs.map((t, i) => ({
              transferId: transfer!.id,
              title: t.title,
              url: t.url,
              faviconUrl: t.faviconUrl ?? null,
              position: i,
            })),
          );
          return transfer!;
        });
        return {
          id: row.id,
          code,
          status: 'pending',
          direction: 'sent',
          tabCount: row.tabCount,
          senderDeviceName: device.profileLabel,
          receiverDeviceName: null,
          expiresAt: row.expiresAt.toISOString(),
          createdAt: row.createdAt.toISOString(),
          claimedAt: null,
        };
      } catch (err) {
        if (attempt < 2 && String((err as { code?: string }).code) === '23505') continue;
        throw err;
      }
    }
    throw new Error('Could not allocate a sharing code');
  }

  private async findByCode(code: string): Promise<TransferRow> {
    const [row] = await this.ctx.db.select().from(transferSessions).where(eq(transferSessions.shareCodeHash, this.hash(code))).limit(1);
    if (!row) throw notFound('No transfer matches this code');
    return row;
  }

  private assertClaimable(row: TransferRow): void {
    const status = effectiveStatus(row);
    if (status === 'claimed') throw conflict('already_claimed', 'This transfer was already received');
    if (status === 'revoked') throw gone('revoked', 'The sender revoked this transfer');
    if (status === 'expired') throw gone('expired', 'This sharing code has expired');
  }

  /** Receiver preview. Authenticated users holding the code may see titles and URLs before accepting. */
  async preview(code: string): Promise<TransferPreview> {
    const row = await this.findByCode(code);
    this.assertClaimable(row);
    const [sender] = await this.ctx.db
      .select({ name: users.name, deviceName: devices.profileLabel })
      .from(users)
      .leftJoin(devices, eq(devices.id, row.senderDeviceId ?? sql`null`))
      .where(eq(users.id, row.senderUserId))
      .limit(1);
    const tabs = await this.ctx.db.select().from(sharedTabs).where(eq(sharedTabs.transferId, row.id)).orderBy(asc(sharedTabs.position));
    return {
      id: row.id,
      senderName: sender?.name ?? 'Unknown',
      senderDeviceName: sender?.deviceName ?? null,
      expiresAt: row.expiresAt.toISOString(),
      tabs: tabs.map((t) => ({ id: t.id, title: t.title, url: t.url, faviconUrl: t.faviconUrl, position: t.position })),
    };
  }

  /**
   * Single-use claim. The conditional UPDATE inside a transaction makes concurrent claims safe:
   * exactly one request flips `pending` to `claimed`; others get 409.
   */
  async claim(userId: string, transferId: string, input: ClaimTransferInput): Promise<ClaimResult> {
    const device = await this.deviceService.requireOwned(userId, input.deviceId);
    const codeHash = this.hash(input.code);
    return this.ctx.db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(transferSessions)
        .set({ status: 'claimed', receiverUserId: userId, receiverDeviceId: device.id, claimedAt: new Date() })
        .where(
          and(
            eq(transferSessions.id, transferId),
            eq(transferSessions.shareCodeHash, codeHash),
            eq(transferSessions.status, 'pending'),
            gt(transferSessions.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!claimed) {
        const [row] = await tx
          .select()
          .from(transferSessions)
          .where(and(eq(transferSessions.id, transferId), eq(transferSessions.shareCodeHash, codeHash)))
          .limit(1);
        if (!row) throw notFound('No transfer matches this code');
        this.assertClaimable(row);
        throw conflict('already_claimed', 'This transfer was already received');
      }
      const tabs = await tx
        .select()
        .from(sharedTabs)
        .where(and(eq(sharedTabs.transferId, transferId), inArray(sharedTabs.id, input.tabIds)))
        .orderBy(asc(sharedTabs.position));
      const safe = tabs.filter((t) => isSafeUrl(t.url));
      // Throwing rolls the claim back, so the code stays usable if nothing valid was selected.
      if (!safe.length) throw badRequest('None of the selected tabs belong to this transfer');
      return { id: transferId, tabs: safe.map((t) => ({ title: t.title, url: t.url, position: t.position })) };
    });
  }

  private summaryQuery() {
    return this.ctx.db
      .select({
        t: transferSessions,
        senderDeviceName: senderDevice.profileLabel,
        receiverDeviceName: receiverDevice.profileLabel,
      })
      .from(transferSessions)
      .leftJoin(senderDevice, eq(senderDevice.id, transferSessions.senderDeviceId))
      .leftJoin(receiverDevice, eq(receiverDevice.id, transferSessions.receiverDeviceId));
  }

  private toSummary(userId: string, r: { t: TransferRow; senderDeviceName: string | null; receiverDeviceName: string | null }): TransferSummary {
    return {
      id: r.t.id,
      status: effectiveStatus(r.t),
      direction: r.t.senderUserId === userId ? 'sent' : 'received',
      tabCount: r.t.tabCount,
      senderDeviceName: r.senderDeviceName,
      receiverDeviceName: r.receiverDeviceName,
      expiresAt: r.t.expiresAt.toISOString(),
      createdAt: r.t.createdAt.toISOString(),
      claimedAt: r.t.claimedAt?.toISOString() ?? null,
    };
  }

  /** Only the sender or the receiver can see a transfer; everyone else gets 404. */
  async get(userId: string, id: string): Promise<TransferSummary> {
    const [row] = await this.summaryQuery()
      .where(and(eq(transferSessions.id, id), or(eq(transferSessions.senderUserId, userId), eq(transferSessions.receiverUserId, userId))))
      .limit(1);
    if (!row) throw notFound('Transfer not found');
    return this.toSummary(userId, row);
  }

  async list(userId: string, page: number, pageSize: number): Promise<Paginated<TransferSummary>> {
    const mine = or(eq(transferSessions.senderUserId, userId), eq(transferSessions.receiverUserId, userId));
    const [rows, [total]] = await Promise.all([
      this.summaryQuery()
        .where(mine)
        .orderBy(desc(transferSessions.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.ctx.db.select({ n: count() }).from(transferSessions).where(mine),
    ]);
    return { items: rows.map((r) => this.toSummary(userId, r)), page, pageSize, total: Number(total?.n ?? 0) };
  }

  /** Sender-only revocation. Shared URLs are deleted immediately. */
  async revoke(userId: string, id: string): Promise<void> {
    await this.ctx.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(transferSessions)
        .where(and(eq(transferSessions.id, id), eq(transferSessions.senderUserId, userId)))
        .limit(1)
        .for('update');
      if (!row) throw notFound('Transfer not found');
      if (effectiveStatus(row) !== 'pending') throw conflict('not_pending', `Transfer is already ${effectiveStatus(row)}`);
      await tx
        .update(transferSessions)
        .set({ status: 'revoked' })
        .where(and(eq(transferSessions.id, id), eq(transferSessions.senderUserId, userId), eq(transferSessions.status, 'pending')));
      await tx.delete(sharedTabs).where(eq(sharedTabs.transferId, id));
    });
  }

  /** Housekeeping: mark abandoned sessions expired and purge URLs of finished transfers. */
  async maintenance(now = new Date()): Promise<{ expired: number; purged: number }> {
    const expired = await this.ctx.db
      .update(transferSessions)
      .set({ status: 'expired' })
      .where(and(eq(transferSessions.status, 'pending'), lt(transferSessions.expiresAt, now)))
      .returning({ id: transferSessions.id });
    const cutoff = new Date(now.getTime() - COMPLETED_RETENTION_MS);
    const old = this.ctx.db
      .select({ id: transferSessions.id })
      .from(transferSessions)
      .where(and(inArray(transferSessions.status, ['claimed', 'expired', 'revoked']), lt(transferSessions.expiresAt, cutoff)));
    const purged = await this.ctx.db.delete(sharedTabs).where(inArray(sharedTabs.transferId, old)).returning({ id: sharedTabs.id });
    return { expired: expired.length, purged: purged.length };
  }
}
