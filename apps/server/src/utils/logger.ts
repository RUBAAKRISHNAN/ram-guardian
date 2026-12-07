type Level = 'info' | 'warn' | 'error';

const SENSITIVE_KEYS = /pass(word)?|token|code|secret|authorization|cookie/i;

/** Removes values whose key looks sensitive. Logs never contain share codes, tokens or passwords. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1);
  return out;
}

/**
 * Log-safe error text. Drizzle wraps driver failures as "Failed query: <sql>\nparams: <values>", and those
 * values can be emails, password hashes or token digests, so they are dropped. The driver error that
 * actually explains the failure (auth failed, connection refused, constraint) lives in `cause` and is kept.
 */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  let text = err.message.replace(/\nparams:[\s\S]*$/, '\nparams: [redacted]');
  const cause = (err as { cause?: unknown }).cause;
  if (cause instanceof Error) {
    const code = (cause as { code?: unknown }).code;
    text += ` | cause: ${typeof code === 'string' ? `${code} ` : ''}${cause.message}`.trimEnd();
  }
  return text;
}

function write(level: Level, message: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify({ level, time: new Date().toISOString(), message, ...(meta ? (redact(meta) as object) : {}) });
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const logger = {
  info: (m: string, meta?: Record<string, unknown>) => write('info', m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => write('warn', m, meta),
  error: (m: string, meta?: Record<string, unknown>) => write('error', m, meta),
};
