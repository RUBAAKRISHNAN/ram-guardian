import type { ManageResult } from '../types';

export function summarizeResults(results: ManageResult[]): string {
  const paused = results.filter((r) => r.state === 'PAUSED').length;
  const managed = results.filter((r) => r.state === 'AUTO_MANAGED').length;
  const skipped = results.length - paused - managed;
  if (results.length === 0) return 'No eligible inactive tabs right now.';
  return `Paused activity in ${paused} tab(s), ${managed} left to Chrome's native throttling, ${skipped} protected or unsupported.`;
}
