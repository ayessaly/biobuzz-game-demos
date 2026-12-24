// Keeps the whole site in the browser, so it opens without internet (for example on the robot's Wi-Fi).
// scripts/offline.mjs fills in the file list and a version made from the files' contents.
const FILES = ["BIOBUZZ-all-demos.html","assets/index-BeBRyis2.js","assets/index-DwL_ph2-.css","","models/field.glb","models/field.json","models/game-foulG402.json","models/game-foulG403.json","models/game-foulG407.json","models/game-foulG408.json","models/game-foulG409.json","models/game-foulG410.json","models/game-foulG421.json","models/game-foulG426.json","models/game-matchNew.json","models/game-matchStrong.json","models/hive_blue.glb","models/hive_red.glb","models/robot.json","models/run-duo.json","models/run-gobilda.json","models/run-park.json","models/run-side.json","models/starterbot.glb"];
// Other sites on the same github.io address have their own caches: touch only names that start with ours.
const OURS = 'biobuzz-demos-', CACHE = OURS + 'ac5183193dac';
const scope = self.registration.scope;

// All files or nothing: a half-saved site is never used.
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(scope + f, { cache: 'no-cache' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((names) => Promise.all(names.filter((n) => n.startsWith(OURS) && n !== CACHE).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));
// A newer version waits until the page asks for it, so one page never mixes two versions.
self.addEventListener('message', (e) => { if (e.data === 'use-new-version') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const file = url.origin + url.pathname, saved = file === `${scope}index.html` ? scope : file;
  // Saved copy first, without asking the network: a Wi-Fi without internet would make the page wait.
  e.respondWith(caches.open(CACHE).then((c) => c.match(saved)).then((r) => r ?? fetch(e.request)));
});
