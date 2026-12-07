import type { Device, DeviceInput } from '@ram-guardian/shared';
import { and, desc, eq } from 'drizzle-orm';
import { devices } from '../database/schema.js';
import { forbidden, notFound } from '../utils/httpError.js';
import type { ServiceContext } from './context.js';

type DeviceRow = typeof devices.$inferSelect;

export function toDevice(d: DeviceRow): Device {
  return { id: d.id, deviceName: d.deviceName, profileLabel: d.profileLabel, lastSeen: d.lastSeen.toISOString() };
}

export const MAX_DEVICES_PER_USER = 50;

export class DeviceService {
  constructor(private readonly ctx: ServiceContext) {}

  /** Registers a device; re-registering the same name + profile label reuses the existing row. */
  async register(userId: string, input: DeviceInput): Promise<{ device: Device; created: boolean }> {
    const [existing] = await this.ctx.db
      .select()
      .from(devices)
      .where(and(eq(devices.userId, userId), eq(devices.deviceName, input.deviceName), eq(devices.profileLabel, input.profileLabel)))
      .limit(1);
    if (existing) {
      const [updated] = await this.ctx.db.update(devices).set({ lastSeen: new Date() }).where(eq(devices.id, existing.id)).returning();
      return { device: toDevice(updated!), created: false };
    }
    const count = (await this.ctx.db.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId))).length;
    if (count >= MAX_DEVICES_PER_USER) throw forbidden('Device limit reached; remove an old device first');
    const [row] = await this.ctx.db.insert(devices).values({ userId, ...input }).returning();
    return { device: toDevice(row!), created: true };
  }

  async list(userId: string): Promise<Device[]> {
    const rows = await this.ctx.db.select().from(devices).where(eq(devices.userId, userId)).orderBy(desc(devices.lastSeen));
    return rows.map(toDevice);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.ctx.db.delete(devices).where(and(eq(devices.id, id), eq(devices.userId, userId))).returning({ id: devices.id });
    if (!deleted.length) throw notFound('Device not found');
  }

  /** Never trust a client-supplied device id: it must belong to the authenticated user. */
  async requireOwned(userId: string, id: string): Promise<DeviceRow> {
    const [row] = await this.ctx.db.select().from(devices).where(and(eq(devices.id, id), eq(devices.userId, userId))).limit(1);
    if (!row) throw forbidden('Device does not belong to this account');
    await this.ctx.db.update(devices).set({ lastSeen: new Date() }).where(eq(devices.id, id));
    return row;
  }
}
