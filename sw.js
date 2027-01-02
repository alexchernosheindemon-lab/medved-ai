const CACHE = 'medved-v23';
const SHELL = ['/', '/index.html', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/manifest.webmanifest', '/shapes.js', '/vendor/katex.min.js', '/audio.js', '/april.js', '/audio/winter.mp3', '/audio/tap.mp3'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Удаляем кэши прежних версий
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('medved-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Не трогаем POST, чужие домены и API
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Сначала сеть, при отсутствии связи — кэш
  e.respondWith(
    fetch(req)
      .then((res) => {
        // Кэшируем только успешные ответы
        if (res.ok && res.type === 'basic' && SHELL.includes(url.pathname) && !url.search) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const home = await caches.match('/index.html');
          if (home) return home;
        }
        return Response.error();
      })
  );
});
