import { sql } from 'drizzle-orm';
import { boolean, check, char, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 100 }).notNull(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
});

/** Opaque login sessions. Only the SHA-256 of the token is stored. */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('sessions_user_idx').on(t.userId),
    expiresIdx: index('sessions_expires_idx').on(t.expiresAt),
  }),
);

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceName: varchar('device_name', { length: 100 }).notNull(),
    profileLabel: varchar('profile_label', { length: 100 }).notNull(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('devices_user_idx').on(t.userId),
  }),
);

export const transferSessions = pgTable(
  'transfer_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senderUserId: uuid('sender_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    senderDeviceId: uuid('sender_device_id').references(() => devices.id, { onDelete: 'set null' }),
    receiverUserId: uuid('receiver_user_id').references(() => users.id, { onDelete: 'set null' }),
    receiverDeviceId: uuid('receiver_device_id').references(() => devices.id, { onDelete: 'set null' }),
    shareCodeHash: char('share_code_hash', { length: 64 }).notNull().unique(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    tabCount: integer('tab_count').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
  },
  (t) => ({
    statusCheck: check('transfer_status_check', sql`${t.status} in ('pending', 'claimed', 'revoked', 'expired')`),
    tabCountCheck: check('transfer_tab_count_check', sql`${t.tabCount} > 0`),
    senderIdx: index('transfers_sender_idx').on(t.senderUserId, t.createdAt),
    receiverIdx: index('transfers_receiver_idx').on(t.receiverUserId, t.createdAt),
    statusExpiresIdx: index('transfers_status_expires_idx').on(t.status, t.expiresAt),
  }),
);

export const sharedTabs = pgTable(
  'shared_tabs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    transferId: uuid('transfer_id')
      .notNull()
      .references(() => transferSessions.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 500 }).notNull(),
    url: varchar('url', { length: 2048 }).notNull(),
    faviconUrl: varchar('favicon_url', { length: 2048 }),
    position: integer('position').notNull(),
  },
  (t) => ({
    transferPositionIdx: uniqueIndex('shared_tabs_transfer_position_idx').on(t.transferId, t.position),
  }),
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index('workspaces_user_idx').on(t.userId, t.updatedAt),
  }),
);

export const workspaceTabs = pgTable(
  'workspace_tabs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 500 }).notNull(),
    url: varchar('url', { length: 2048 }).notNull(),
    faviconUrl: varchar('favicon_url', { length: 2048 }),
    position: integer('position').notNull(),
    groupName: varchar('group_name', { length: 100 }),
    groupColor: varchar('group_color', { length: 20 }),
    pinned: boolean('pinned').notNull().default(false),
  },
  (t) => ({
    workspacePositionIdx: uniqueIndex('workspace_tabs_position_idx').on(t.workspaceId, t.position),
  }),
);

export const optimizationEvents = pgTable(
  'optimization_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventType: varchar('event_type', { length: 40 }).notNull(),
    timestamp: timestamp('timestamp', { withTimezone: true }).notNull(),
    metadata: jsonb('metadata').$type<Record<string, string | number | boolean>>().notNull().default({}),
  },
  (t) => ({
    userTimeIdx: index('optimization_events_user_time_idx').on(t.userId, t.timestamp),
  }),
);
