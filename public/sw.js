// Service Worker — Viral Studio AI
// • Cache-first: assets estáticos versionados (/_next/static, ícones, splash, fontes)
// • Network-first com fallback: navegações (HTML) → página offline
// • NUNCA armazena /api (vídeos, análises e sessões são privados)
const V = "vs-v2";
const STATIC = `${V}-static`;
const SHELL = `${V}-shell`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/offline.html", "/icon-192.png", "/apple-icon.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !k.startsWith(V)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/api/")) return; // privado: sempre rede, sem cache
  if (req.headers.has("range")) return; // vídeo: deixa o navegador falar com o servidor

  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(async () => (await caches.match("/offline.html")) || Response.error()));
    return;
  }
  if (u.pathname.startsWith("/_next/static/") || /\.(png|svg|woff2?|ico)$/.test(u.pathname) || u.pathname.startsWith("/splash/")) {
    e.respondWith(
      caches.open(STATIC).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  }
});
