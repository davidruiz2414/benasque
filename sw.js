// Sin cobertura en el monte: la app y los dibujos salen de la caché; plan.json se pide primero a la red.
const C = "benasque-v1";
const BASE = ["./", "./index.html", "./plan.json", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // Supabase y fuentes van directas
  const red = () => fetch(e.request).then(r => { const copia = r.clone(); caches.open(C).then(c => c.put(e.request, copia)); return r; });
  if (u.pathname.includes("/img/")) e.respondWith(caches.match(e.request).then(r => r || red()));
  else e.respondWith(red().catch(() => caches.match(e.request).then(r => r || caches.match("./index.html"))));
});
