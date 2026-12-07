/** Crockford base32: no I, L, O or U, so codes are easy to read aloud and type. */
export const SHARE_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 10 symbols x 5 bits = 50 bits of entropy. Combined with expiry and rate limits this is not guessable. */
export const SHARE_CODE_LENGTH = 10;

/** Canonical form used for hashing: upper-case, separators removed, ambiguous symbols mapped. */
export function canonicalizeShareCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function isValidShareCode(input: string): boolean {
  const code = canonicalizeShareCode(input);
  if (code.length !== SHARE_CODE_LENGTH) return false;
  for (const ch of code) if (!SHARE_CODE_ALPHABET.includes(ch)) return false;
  return true;
}

/** "ABCDE12345" -> "ABCDE-12345" for display. */
export function formatShareCode(code: string): string {
  const c = canonicalizeShareCode(code);
  return `${c.slice(0, 5)}-${c.slice(5)}`;
}
