/* =====================================================================
   Service worker — fonctionnement hors ligne + notifications
   - Coquille de l'appli mise en cache (fonctionne sans réseau)
   - Bibliothèques CDN et photos produits mises en cache au fil de l'eau
   - Supabase et Open Food Facts : toujours en direct (jamais en cache)
   - Vérification périodique des dates (Android, appli installée)
   ===================================================================== */

const VERSION = 'gm-v2';               // ⚠️ Incrémenter à chaque déploiement
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/config.js', './js/db.js', './js/sync.js', './js/store.js',
  './js/status.js', './js/categories.js', './js/openfacts.js', './js/scanner.js',
  './js/ui.js', './js/demo.js', './js/export.js', './js/notify.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Données en direct : ne jamais mettre en cache
  if (url.hostname.endsWith('supabase.co') || url.pathname.includes('/api/v')) return;

  // Fichiers de l'appli : réseau d'abord (toujours la dernière version), cache si hors ligne
  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req, SHELL_CACHE));
    return;
  }

  // Bibliothèques CDN (versions figées) et images produits : cache d'abord
  if (url.hostname.includes('jsdelivr.net') || req.destination === 'image') {
    e.respondWith(cacheFirst(req, RUNTIME_CACHE));
  }
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    // Délai court : sur un réseau très lent on se rabat sur le cache
    const res = await Promise.race([
      fetch(req, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
    ]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html'));
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    // Les images d'autres sites arrivent en « opaque » (status 0) : on les garde quand même
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return new Response('', { status: 504 });
  }
}

/* ---------- Notifications : clic = ouvrir l'écran « À consommer » ---------- */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) { all[0].focus(); all[0].navigate && all[0].navigate('./index.html#/priorite'); return; }
    await self.clients.openWindow('./index.html#/priorite');
  })());
});

/* ---------- Vérification périodique (Chrome Android, appli installée) ---------- */
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'check-expiry') e.waitUntil(checkExpiryInBackground());
});

// Lecture directe de la base locale (même structure que js/db.js)
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('garde-manger', 1);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function getAll(db, store) {
  return new Promise((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function getMeta(db, key) {
  return new Promise((resolve) => {
    const r = db.transaction('meta').objectStore('meta').get(key);
    r.onsuccess = () => resolve(r.result ? r.result.value : undefined);
    r.onerror = () => resolve(undefined);
  });
}
function setMeta(db, key, value) {
  return new Promise((resolve) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key, value });
    tx.oncomplete = resolve; tx.onerror = resolve;
  });
}
// Même règle que js/status.js
function statusOf(item, today) {
  if (!item.expiry) return 'green';
  const exp = new Date(item.expiry + 'T00:00:00');
  if (exp < today) return 'red';
  const limit = new Date(today); limit.setMonth(limit.getMonth() + 6);
  return exp <= limit ? 'orange' : 'green';
}

async function checkExpiryInBackground() {
  const db = await idb();
  if ((await getMeta(db, 'notifEnabled')) !== true) return;
  const items = (await getAll(db, 'items')).filter((i) => !i.deleted && i.quantity > 0);
  const notified = (await getMeta(db, 'notified')) || {};
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const changed = { orange: [], red: [] };
  for (const it of items) {
    const s = statusOf(it, today);
    if ((s === 'orange' || s === 'red') && notified[it.id] !== s) { changed[s].push(it.name); notified[it.id] = s; }
  }
  await setMeta(db, 'notified', notified);
  const parts = [];
  if (changed.red.length) parts.push(`🔴 Périmé : ${changed.red.slice(0, 4).join(', ')}${changed.red.length > 4 ? '…' : ''}`);
  if (changed.orange.length) parts.push(`🟠 À consommer bientôt : ${changed.orange.slice(0, 4).join(', ')}${changed.orange.length > 4 ? '…' : ''}`);
  if (parts.length) {
    await self.registration.showNotification('Mon Garde-Manger', {
      body: parts.join('\n'), icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'gm-expiry'
    });
  }
}
