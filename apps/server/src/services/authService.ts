import type { AuthResponse, LoginInput, PublicUser, RegisterInput } from '@ram-guardian/shared';
import bcrypt from 'bcrypt';
import { and, eq, gt } from 'drizzle-orm';
import { sessions, users } from '../database/schema.js';
import { generateSessionToken, sha256Hex } from '../utils/crypto.js';
import { conflict, HttpError } from '../utils/httpError.js';
import type { ServiceContext } from './context.js';

type UserRow = typeof users.$inferSelect;

export function toPublicUser(u: UserRow): PublicUser {
  return { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt.toISOString() };
}

// Compared against when the email is unknown, so response time does not reveal which emails exist.
let dummyHash: string | null = null;

export class AuthService {
  constructor(private readonly ctx: ServiceContext) {}

  private async createSession(user: UserRow): Promise<AuthResponse> {
    const token = generateSessionToken();
    const expiresAt = new Date(Date.now() + this.ctx.config.SESSION_TTL_DAYS * 86_400_000);
    await this.ctx.db.insert(sessions).values({ userId: user.id, tokenHash: sha256Hex(token), expiresAt });
    return { user: toPublicUser(user), token, expiresAt: expiresAt.toISOString() };
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    const passwordHash = await bcrypt.hash(input.password, this.ctx.config.BCRYPT_ROUNDS);
    const inserted = await this.ctx.db
      .insert(users)
      .values({ name: input.name, email: input.email, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning();
    const user = inserted[0];
    if (!user) throw conflict('email_taken', 'An account with this email already exists');
    return this.createSession(user);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const [user] = await this.ctx.db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (!user) {
      dummyHash ??= await bcrypt.hash('not-a-real-password', this.ctx.config.BCRYPT_ROUNDS);
      await bcrypt.compare(input.password, dummyHash);
      throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect');
    }
    if (!(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect');
    }
    return this.createSession(user);
  }

  async logout(token: string): Promise<void> {
    await this.ctx.db.delete(sessions).where(eq(sessions.tokenHash, sha256Hex(token)));
  }

  /** Resolves a bearer/cookie token to its user, or null when missing, unknown or expired. */
  async authenticate(token: string): Promise<{ user: UserRow; sessionId: string } | null> {
    const rows = await this.ctx.db
      .select({ user: users, sessionId: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, sha256Hex(token)), gt(sessions.expiresAt, new Date())))
      .limit(1);
    return rows[0] ?? null;
  }
}
