// Sin cobertura en el monte: la app y los dibujos salen de la caché; plan.json se pide primero a la red.
const C = "benasque-v5";
const BASE = ["./", "./index.html", "./plan.json", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("benasque-") && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // Supabase y fuentes van directas
  const red = () => fetch(e.request).then(r => { const copia = r.clone(); caches.open(C).then(c => c.put(e.request, copia)); return r; });
  if (u.pathname.includes("/img/")) e.respondWith(caches.match(e.request).then(r => r || red()));
  else e.respondWith(red().catch(() => caches.match(e.request).then(r => r || caches.match("./index.html"))));
});
// Avisos: llegan aunque la app esté cerrada
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: "Benasque", cuerpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Benasque", {
    body: d.cuerpo || "", icon: "icon-192.png", badge: "icon-192.png", tag: "benasque", renotify: true,
    data: { url: new URL(d.url || "./", self.registration.scope).href }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = e.notification.data && e.notification.data.url || self.registration.scope;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.navigate(url); return w.focus(); }
    return clients.openWindow(url);
  }));
});
