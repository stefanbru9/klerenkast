// Gedeeld door de HUD (hud/sw.js) en de kledingkast (sw.js). Die geven elk hun eigen LA en PAGINA.
self.addEventListener("install", (gebeurtenis) => { self.skipWaiting(); gebeurtenis.waitUntil(caches.open(LA).then((la) => la.addAll(PAGINA))); });
self.addEventListener("activate", (gebeurtenis) => gebeurtenis.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (gebeurtenis) => {
  const { request } = gebeurtenis, adres = new URL(request.url);
  // De stem van Jarvis is groot en bewaart zichzelf al. De modellen voor foto's zijn te groot voor een kopie.
  if (request.method !== "GET" || adres.origin !== location.origin || /\/phonon\/|\.onnx$/.test(adres.pathname)) return;
  adres.search = ""; // na het inloggen bij Spotify staat er een code in het adres, die hoort niet in de kopie
  gebeurtenis.respondWith((async () => {
    try {
      const antwoord = await fetch(request), kopie = antwoord.clone();
      if (antwoord.ok) gebeurtenis.waitUntil(caches.open(LA).then((la) => la.put(adres.href, kopie)));
      return antwoord;
    } catch (fout) {
      return await caches.match(adres.href, { cacheName: LA }) ?? Promise.reject(fout);
    }
  })());
});
