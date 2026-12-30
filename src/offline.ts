/** Saves the site in the browser on the first visit (scripts/sw.js), so it opens later without internet. */
import { isLocalCopy } from './data';

/** 'saved': just saved for the first time. 'ready': was saved before. 'update': a newer version is saved and comes with the next reload. */
export type OfflineState = 'saved' | 'ready' | 'update';

/** A page that was just opened and not yet used can simply load again. */
const FRESH = 20_000;

export async function keepOffline(show: (state: OfflineState) => void) {
  // The downloaded file needs no saving, and browsers allow it only on https or localhost.
  if (isLocalCopy || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    let used = false;
    for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, () => { used = true; }, { once: true, capture: true });
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data !== 'new-version') return;
      e.ports[0]?.postMessage('mine');
      if (!used && performance.now() < FRESH) location.reload(); else show('update');
    });
    navigator.serviceWorker.startMessages();
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    if (reg.active) show('ready');
    else {
      const worker = reg.installing ?? reg.waiting;
      worker?.addEventListener('statechange', () => { if (worker.state === 'activated') show('saved'); });
    }
    window.addEventListener('online', () => { reg.update().catch(() => { /* next time */ }); });
    // A tab that stays open for days looks for a newer version when it comes back.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => { /* offline */ }); });
  } catch { /* private windows and full disks may refuse: the page still works online */ }
}
