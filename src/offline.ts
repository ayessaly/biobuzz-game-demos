/** Saves the site in the browser on the first visit (scripts/sw.js), so it opens later without internet. */
import { isLocalCopy } from './data';

/** 'saved': just saved for the first time. 'ready': was saved before. 'update': a newer version is saved and waits. */
export type OfflineState = 'saved' | 'ready' | 'update';

let registration: ServiceWorkerRegistration | undefined;

export async function keepOffline(show: (state: OfflineState) => void) {
  // The downloaded file needs no saving, and browsers allow it only on https or localhost.
  if (isLocalCopy || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const reg = registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    if (reg.waiting) show('update');
    else if (reg.active) show('ready');
    const watch = (worker: ServiceWorker | null) => {
      const first = !reg.active;
      worker?.addEventListener('statechange', () => {
        if (first && worker.state === 'activated') show('saved');
        if (!first && worker.state === 'installed') show('update');
      });
    };
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    window.addEventListener('online', () => { reg.update().catch(() => { /* next time */ }); });
  } catch { /* private windows and full disks may refuse: the page still works online */ }
}

/** Switches to the newer version, if one waits. Reload after it. */
export async function useNewVersion() {
  const waiting = registration?.waiting;
  if (!waiting) return;
  await new Promise<void>((done) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true });
    setTimeout(done, 2000);
    waiting.postMessage('use-new-version');
  });
}
