import type { ManageResult } from '../types';

export function summarizeResults(results: ManageResult[]): string {
  const unloaded = results.filter((r) => r.state === 'UNLOADED').length;
  const paused = results.filter((r) => r.state === 'PAUSED').length;
  const managed = results.filter((r) => r.state === 'AUTO_MANAGED').length;
  const skipped = results.length - unloaded - paused - managed;
  if (results.length === 0) return 'No eligible inactive tabs right now.';
  if (unloaded > 0) return `Unloaded ${unloaded} idle tab(s) to free memory. ${skipped} protected or unsupported.`;
  return `Paused activity in ${paused} tab(s), ${managed} left to Chrome's native throttling, ${skipped} protected or unsupported.`;
}
