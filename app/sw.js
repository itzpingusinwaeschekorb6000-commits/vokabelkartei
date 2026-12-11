/* Macht die App ohne Internet nutzbar.
   Eigene Dateien: erst das Netz fragen (damit Neues gleich ankommt), sonst die gespeicherte Fassung.
   Schriften und Texterkennung ändern sich nie: erst die gespeicherte Fassung. Bei neuer Version von vendor/ FEST hochzählen. */
const HUELLE = 'huelle-1', FEST = 'fest-1';
const DATEIEN = ['./', 'app.css', 'app.js', 'speicher.js', 'vokabeln.js', 'gespraech.js', 'ki.js', 'teilen.js', 'einlesen.js', 'beispiel.json', 'manifest.webmanifest', 'symbol/icon.svg',
  ...['atkinson-hyperlegible-latin-400-normal', 'atkinson-hyperlegible-latin-700-normal', 'atkinson-hyperlegible-latin-ext-400-normal', 'atkinson-hyperlegible-latin-ext-700-normal', 'shantell-sans-latin-600-normal', 'shantell-sans-latin-700-normal', 'shantell-sans-latin-ext-600-normal', 'shantell-sans-latin-ext-700-normal'].map(f => `schrift/${f}.woff2`)];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.all([HUELLE, FEST].map(async n => (await caches.open(n)).addAll(DATEIEN.filter(d => (n === FEST) === d.startsWith('schrift/')).map(d => new Request(d, { cache: 'reload' }))))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n !== HUELLE && n !== FEST) await caches.delete(n);
  await self.clients.claim();
})()));

const behalte = async (name, req, res) => { if (res.ok) await (await caches.open(name)).put(req, res.clone()); return res; };
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), hier = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== hier.origin) return;
  const pfad = url.pathname.slice(hier.pathname.length);
  if (/^(vendor|schrift)\//.test(pfad)) {
    e.respondWith(caches.match(e.request).then(da => da || fetch(e.request).then(res => behalte(FEST, e.request, res))));
    return;
  }
  const seite = e.request.mode === 'navigate', schluessel = seite ? hier.href : e.request;
  e.respondWith((async () => {
    const da = await caches.match(schluessel, { ignoreSearch: true });
    const netz = fetch(e.request).then(res => behalte(HUELLE, schluessel, res));
    if (!da) return netz;
    return Promise.race([netz.catch(() => da), new Promise(r => setTimeout(() => r(da), 3000))]);
  })());
});
