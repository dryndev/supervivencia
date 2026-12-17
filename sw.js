// Service worker: guarda la app en el móvil para que abra sin conexión.
// Cada vez que se cambie algún archivo de la app, hay que subir el número de VERSION:
// los móviles detectan la versión nueva y muestran el aviso "Actualizar".
const VERSION = 'supervivencia-v23';
const ARCHIVOS = ['./', 'index.html', 'styles.css', 'retos.js', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' = saltarse la caché HTTP del navegador y bajar siempre lo último
  // Si algún archivo llega vacío o con error (a veces el servidor lo sirve mal unos minutos), la instalación
  // falla y el móvil sigue con la versión anterior: lo vuelve a intentar más tarde en vez de quedarse en negro.
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    for (const u of ARCHIVOS) {
      const r = await fetch(new Request(u, { cache: 'reload' }));
      if (!r.ok || (await r.clone().blob()).size === 0) throw new Error(`Archivo vacío o con error: ${u}`);
      await c.put(u, r);
    }
    // Si la versión instalada se quedó con la app vacía (pantalla negra), no puede mostrar "Actualizar":
    // en ese caso esta versión se activa sola.
    for (const k of await caches.keys()) {
      if (k === VERSION) continue;
      const viejo = await (await caches.open(k)).match('app.js');
      if (viejo && (await viejo.blob()).size === 0) { self.skipWaiting(); break; }
    }
  })());
});

// La app manda este mensaje cuando el usuario pulsa "Actualizar"
self.addEventListener('message', e => { if (e.data === 'actualizar') self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION)
      .then(c => c.match(req, { ignoreSearch: true }))
      .then(r => r || fetch(req))
  );
});
