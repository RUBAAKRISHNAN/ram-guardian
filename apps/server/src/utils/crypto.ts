import { SHARE_CODE_ALPHABET, SHARE_CODE_LENGTH } from '@ram-guardian/shared';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** 256-bit opaque session token, URL-safe. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Sharing code from a CSPRNG with no modulo bias (randomInt is uniform). */
export function generateShareCode(): string {
  let code = '';
  for (let i = 0; i < SHARE_CODE_LENGTH; i++) code += SHARE_CODE_ALPHABET[randomInt(SHARE_CODE_ALPHABET.length)];
  return code;
}

/** Keyed hash of a canonical share code. A database leak alone cannot be used to test codes. */
export function hashShareCode(canonicalCode: string, pepper: string): string {
  return createHmac('sha256', pepper).update(canonicalCode).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
