// Keeps the whole site in the browser, so it opens without internet (for example on the robot's Wi-Fi).
// scripts/offline.mjs fills in the file list and a version made from the files' contents.
const FILES = ["BIOBUZZ-all-demos.html","assets/index-BGT2XEoU.js","assets/index-LP8VtMaf.css","","models/field.glb","models/field.json","models/game-codeRoute.json","models/game-codeTwoTips.json","models/game-foulG402.json","models/game-foulG403.json","models/game-foulG407.json","models/game-foulG408.json","models/game-foulG409.json","models/game-foulG410.json","models/game-foulG421.json","models/game-foulG426.json","models/game-matchNew.json","models/game-matchStrong.json","models/hive_blue.glb","models/hive_red.glb","models/robot.json","models/run-duo.json","models/run-gobilda.json","models/run-park.json","models/run-side.json","models/starterbot.glb"];
// Other sites on the same github.io address have their own caches: touch only names that start with ours.
const VERSION = '07cb7211bb01', OURS = 'biobuzz-demos-', CACHE = OURS + VERSION;
const scope = self.registration.scope;

// All files or nothing: a half-saved site is never used.
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(scope + f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
// A newer version takes over at once: people must not stay on an old copy without noticing.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const old = (await caches.keys()).filter((n) => n.startsWith(OURS) && n !== CACHE);
  await Promise.all(old.map((n) => caches.delete(n)));
  await self.clients.claim();
  if (old.length) await Promise.all((await self.clients.matchAll({ type: 'window' })).map(renew));
})()));

/** Tells an open page. It answers and picks a good moment itself; pages from before 30 December 2026 do not answer and are loaded again. */
async function renew(client) {
  const answered = await new Promise((done) => {
    const line = new MessageChannel();
    line.port1.onmessage = () => done(true);
    setTimeout(() => done(false), 1000);
    client.postMessage('new-version', [line.port2]);
  });
  if (answered) return;
  // Another query: with the same address and a #name the browser would only scroll.
  const url = new URL(client.url);
  url.searchParams.set('v', VERSION);
  // Not awaited: the page's request is answered only after this worker is active, so waiting here would block both.
  void client.navigate(url.href).catch(() => {});
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const file = url.origin + url.pathname, saved = file === `${scope}index.html` ? scope : file;
  // Saved copy first, without asking the network: a Wi-Fi without internet would make the page wait.
  e.respondWith(caches.open(CACHE).then((c) => c.match(saved)).then((r) => r ?? fetch(e.request)));
});
