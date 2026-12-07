/**
 * Page-side integrations injected with chrome.scripting.executeScript.
 *
 * What this can and cannot do (be honest in the UI about it):
 * - Chrome already throttles timers and stops rendering in hidden tabs. We cannot freeze a
 *   page's JavaScript; no public extension API supports that.
 * - We CAN pause HTML5 media that is still playing while the tab is hidden (muted autoplay
 *   videos, background streams), and resume exactly those elements later.
 * - Cooperative websites can listen for `ramguardian:pause` / `ramguardian:resume` events on
 *   `window` and acknowledge by setting `document.documentElement.dataset.ramGuardian`.
 *
 * These functions are serialized into the page, so they must not reference anything outside
 * their own bodies.
 */

export interface PauseResult {
  mediaPaused: number;
  cooperative: boolean;
  visibility: DocumentVisibilityState;
}

export interface ResumeResult {
  mediaResumed: number;
  cooperative: boolean;
}

export function pageSidePause(): PauseResult {
  const MARK = 'data-ram-guardian-paused';
  let mediaPaused = 0;
  document.querySelectorAll('video, audio').forEach((node) => {
    const el = node as HTMLMediaElement;
    if (!el.paused && !el.ended) {
      el.pause();
      if (el.paused) {
        el.setAttribute(MARK, '1');
        mediaPaused += 1;
      }
    }
  });
  const root = document.documentElement;
  const before = root.dataset.ramGuardian;
  window.dispatchEvent(new CustomEvent('ramguardian:pause'));
  const cooperative = root.dataset.ramGuardian === 'paused' && before !== 'paused';
  return { mediaPaused, cooperative, visibility: document.visibilityState };
}

export function pageSideResume(): ResumeResult {
  const MARK = 'data-ram-guardian-paused';
  let mediaResumed = 0;
  document.querySelectorAll(`[${MARK}]`).forEach((node) => {
    const el = node as HTMLMediaElement;
    el.removeAttribute(MARK);
    // play() can be rejected by autoplay policy; the element simply stays paused then.
    void el.play()?.catch(() => undefined);
    mediaResumed += 1;
  });
  const root = document.documentElement;
  window.dispatchEvent(new CustomEvent('ramguardian:resume'));
  const cooperative = root.dataset.ramGuardian === 'resumed';
  return { mediaResumed, cooperative };
}

/** Summarizes per-frame results into the action list stored for the tab. */
export function summarizePause(results: Array<PauseResult | undefined | null>): string[] {
  let media = 0;
  let coop = false;
  for (const r of results) {
    if (!r) continue;
    media += r.mediaPaused;
    coop ||= r.cooperative;
  }
  const actions: string[] = [];
  if (media > 0) actions.push(`media:${media}`);
  if (coop) actions.push('cooperative');
  return actions;
}

export function describeActions(actions: string[]): string {
  const parts: string[] = [];
  for (const a of actions) {
    if (a.startsWith('media:')) {
      const n = Number(a.slice(6));
      parts.push(`paused ${n} media element${n === 1 ? '' : 's'}`);
    } else if (a === 'cooperative') parts.push('site acknowledged pause');
  }
  return parts.join(', ');
}
