import { describe, expect, it } from 'vitest';
import {
  canonicalizeShareCode,
  claimTransferSchema,
  domainMatches,
  formatShareCode,
  isSafeUrl,
  isValidShareCode,
  normalizeDomainRule,
  normalizeUrl,
  tabPayloadSchema,
} from '../index.js';

describe('isSafeUrl', () => {
  it.each(['https://example.com', 'http://localhost:3000/a?b=1#c', 'https://sub.example.co.uk/path'])('accepts %s', (u) => {
    expect(isSafeUrl(u)).toBe(true);
  });
  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'chrome://settings',
    'blob:https://example.com/x',
    'https://user:pass@example.com',
    'not a url',
    '',
    `https://example.com/${'a'.repeat(3000)}`,
  ])('rejects %s', (u) => {
    expect(isSafeUrl(u)).toBe(false);
  });
});

describe('normalizeUrl', () => {
  it('treats host case, default port, trailing root slash and tracking params as equal', () => {
    const a = normalizeUrl('https://EXAMPLE.com:443/?utm_source=x');
    const b = normalizeUrl('https://example.com');
    expect(a).toBe(b);
  });
  it('keeps meaningful differences', () => {
    expect(normalizeUrl('https://a.com/x?id=1')).not.toBe(normalizeUrl('https://a.com/x?id=2'));
    expect(normalizeUrl('https://a.com/#/inbox')).not.toBe(normalizeUrl('https://a.com/#/sent'));
  });
  it('sorts query params', () => {
    expect(normalizeUrl('https://a.com/?b=2&a=1')).toBe(normalizeUrl('https://a.com/?a=1&b=2'));
  });
});

describe('domain rules', () => {
  it('normalizes input', () => {
    expect(normalizeDomainRule('https://www.YouTube.com/watch?v=1')).toBe('youtube.com');
    expect(normalizeDomainRule('*.google.com')).toBe('*.google.com');
    expect(normalizeDomainRule('not a domain!')).toBeNull();
  });
  it('matches subdomains', () => {
    expect(domainMatches('google.com', 'mail.google.com')).toBe(true);
    expect(domainMatches('google.com', 'notgoogle.com')).toBe(false);
  });
});

describe('share codes', () => {
  it('canonicalizes ambiguous characters', () => {
    expect(canonicalizeShareCode('abcde-o1il0')).toBe('ABCDE01110');
    expect(isValidShareCode('ABCDE-12345')).toBe(true);
    expect(isValidShareCode('ABCDE-1234')).toBe(false);
    expect(isValidShareCode('ABCDE-1234U')).toBe(false);
    expect(formatShareCode('abcde12345')).toBe('ABCDE-12345');
  });
  it('claim schema rejects malformed codes', () => {
    const r = claimTransferSchema.safeParse({
      code: '!!!',
      deviceId: '00000000-0000-4000-8000-000000000000',
      tabIds: ['00000000-0000-4000-8000-000000000000'],
    });
    expect(r.success).toBe(false);
  });
});

describe('tabPayloadSchema', () => {
  it('rejects unsafe urls and drops unsafe favicons', () => {
    expect(tabPayloadSchema.safeParse({ title: 'x', url: 'javascript:1', position: 0 }).success).toBe(false);
    const ok = tabPayloadSchema.parse({ title: 'x', url: 'https://a.com', faviconUrl: 'data:image/png;base64,AA', position: 0 });
    expect(ok.faviconUrl).toBeNull();
  });
});
