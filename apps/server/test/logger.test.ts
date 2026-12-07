import { describe, expect, it } from 'vitest';
import { describeError } from '../src/utils/logger.js';

describe('describeError', () => {
  it('drops query params (emails, password hashes) and keeps the driver root cause', () => {
    const cause = Object.assign(new Error('password authentication failed for user "app"'), { code: '28P01' });
    const err = new Error('Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: a@example.test,$2b$12$secrethash', {
      cause,
    });
    const text = describeError(err);
    expect(text).not.toContain('a@example.test');
    expect(text).not.toContain('$2b$12$secrethash');
    expect(text).toContain('params: [redacted]');
    expect(text).toContain('cause: 28P01 password authentication failed');
  });

  it('handles plain errors and non-errors', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError('text')).toBe('text');
  });
});
