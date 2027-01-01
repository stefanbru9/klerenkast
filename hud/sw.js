// Laat de HUD ook openen zonder internet. Altijd eerst het internet, zodat een nieuwe versie nooit blijft hangen; de kopie is alleen voor als dat niet lukt.
const LA = "hud-pagina", PAGINA = ["./", "telefoon.css", "mimir.js", "wedstrijden.js", "vandaag.js", "vrijetijd.js", "koppel.js", "manifest.webmanifest", "icoon.png"];
self.addEventListener("install", (gebeurtenis) => { self.skipWaiting(); gebeurtenis.waitUntil(caches.open(LA).then((la) => la.addAll(PAGINA))); });
self.addEventListener("activate", (gebeurtenis) => gebeurtenis.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (gebeurtenis) => {
  const { request } = gebeurtenis, adres = new URL(request.url);
  // De stem van Jarvis is groot en bewaart zichzelf al.
  if (request.method !== "GET" || adres.origin !== location.origin || adres.pathname.includes("/phonon/")) return;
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
