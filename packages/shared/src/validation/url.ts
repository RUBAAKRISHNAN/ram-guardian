/** Schemes that may be shared, saved in workspaces, or opened from a transfer. */
export const SAFE_URL_PROTOCOLS = ['http:', 'https:'] as const;

export const MAX_URL_LENGTH = 2048;

/**
 * Returns true only for absolute http(s) URLs without embedded credentials.
 * Rejects javascript:, data:, file:, chrome:, blob: and every other scheme.
 */
export function isSafeUrl(input: string): boolean {
  if (typeof input !== 'string' || input.length === 0 || input.length > MAX_URL_LENGTH) return false;
  // Control characters and whitespace can be used to smuggle schemes past naive parsers.
  if (/[\u0000-\u001F\u007F\s]/.test(input)) return false;
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return false;
  }
  if (!(SAFE_URL_PROTOCOLS as readonly string[]).includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  if (!parsed.hostname) return false;
  return true;
}

/** Tracking parameters removed during duplicate detection. They never change page content. */
const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'fbclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src',
]);

/**
 * Normalizes a URL for duplicate detection. Conservative on purpose: only removes
 * differences that cannot change which page is shown (case of scheme/host, default
 * ports, trailing slash on the path root, known tracking params, empty fragments).
 * Fragments are kept because single-page apps route with them.
 */
export function normalizeUrl(input: string): string {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return input.trim();
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return parsed.href;
  parsed.hostname = parsed.hostname.toLowerCase();
  if ((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443')) {
    parsed.port = '';
  }
  for (const key of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  if (parsed.hash === '#') parsed.hash = '';
  let href = parsed.href;
  if (parsed.pathname === '/' && !parsed.search && !parsed.hash) href = href.replace(/\/$/, '');
  return href;
}

/** Extracts a lower-case hostname without a leading "www.", or null for non-web URLs. */
export function hostnameOf(input: string | undefined | null): string | null {
  if (!input) return null;
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * Validates a user-entered protected-website rule ("example.com", "*.example.com",
 * or a full URL) and returns the normalized hostname pattern, or null if invalid.
 */
export function normalizeDomainRule(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;
  if (value.includes('://')) {
    const host = hostnameOf(value);
    if (!host) return null;
    value = host;
  }
  value = value.replace(/^www\./, '').replace(/\/.*$/, '');
  const wildcard = value.startsWith('*.');
  const host = wildcard ? value.slice(2) : value;
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host)) {
    return null;
  }
  return wildcard ? `*.${host}` : host;
}

/** True when `hostname` is covered by `rule` (exact host, or any subdomain). */
export function domainMatches(rule: string, hostname: string): boolean {
  const base = rule.startsWith('*.') ? rule.slice(2) : rule;
  return hostname === base || hostname.endsWith(`.${base}`);
}
