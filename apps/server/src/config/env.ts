import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  /** Secret mixed into share-code hashes (HMAC). Rotate to invalidate all pending codes. */
  SHARE_CODE_PEPPER: z.string().min(32, 'SHARE_CODE_PEPPER must be at least 32 characters'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  /** Comma-separated exact origins, e.g. chrome-extension://<id>,https://app.example.com */
  CORS_ORIGINS: z.string().default(''),
  /** Development convenience: accept any chrome-extension:// origin. Never enable in production. */
  ALLOW_ANY_EXTENSION_ORIGIN: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  RATE_LIMIT_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const config = parsed.data;
  if (config.NODE_ENV === 'production' && config.ALLOW_ANY_EXTENSION_ORIGIN) {
    throw new Error('ALLOW_ANY_EXTENSION_ORIGIN must be false in production; list your extension origin in CORS_ORIGINS');
  }
  return config;
}
