// @ts-check
/**
 * Service Worker: hält alle Dateien der App im Zwischenspeicher, damit sie offline startet.
 * Eigene Dateien kommen immer aus dem Zwischenspeicher; Anfragen an fremde Adressen gehen unverändert ins Netz.
 * Bei jeder Änderung an einer Datei der App VERSION hier und in `js/version.js` erhöhen (R15), sonst sehen installierte
 * Apps sie nicht.
 */

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

/** Vorsilbe aller Zwischenspeicher dieser App. Unter derselben Adresse (…github.io) können weitere Apps liegen. */
const VORSILBE = 'reisekasse-';
const VERSION = '1.4.0';
const ZWISCHENSPEICHER = `${VORSILBE}${VERSION}`;

/** Alle Dateien der App. Ein Test prüft, dass die Liste zum Ordner passt. */
const DATEIEN = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'bilder/symbol.svg',
  'bilder/symbol-192.png',
  'bilder/symbol-512.png',
  'bilder/apple-touch-icon.png',
  'js/darstellung.js',
  'js/main.js',
  'js/version.js',
  'js/versionen.js',
  'js/berechnung.js',
  'js/eintraege.js',
  'js/datenbank.js',
  'js/kasse.js',
  'js/geld.js',
  'js/waehrungsliste.js',
  'js/datum.js',
  'js/kurse.js',
  'js/kategorien.js',
  'js/sicherung.js',
  'js/tabelle.js',
  'js/ui/dom.js',
  'js/ui/bausteine.js',
  'js/ui/app.js',
  'js/ui/abgleich.js',
  'js/ui/abgleich-symbol.js',
  'js/ui/app-einstellungen.js',
  'js/ui/kopf.js',
  'js/ui/ausgaben.js',
  'js/ui/auswertung.js',
  'js/ui/einstellungen.js',
  'js/ui/reise-neu.js',
  'js/ui/reisen-loeschen.js',
  'js/ui/person.js',
  'js/ui/konto.js',
  'js/ui/reisen.js',
  'js/ui/erfassen.js',
  'js/ui/saldo.js',
  'js/ui/sicherung.js',
  'js/ui/teilen.js',
  'js/ui/darstellung.js',
  'js/ui/version.js',
  'js/ui/versionen.js',
  'js/ui/waehrungswahl.js',
  'js/ui/altimport.js',
  'js/ui/kategorien-pruefen.js',
  'js/abrechnung.js',
  'js/auswertung.js',
  'js/altdatei.js',
  'js/verschluesselung.js',
  'js/schluesselablage.js',
  'js/github.js',
  'js/abgleich.js',
];

sw.addEventListener('install', (ereignis) => {
  ereignis.waitUntil(
    (async () => {
      const cache = await caches.open(ZWISCHENSPEICHER);
      await cache.addAll(DATEIEN.map((datei) => new Request(datei, { cache: 'reload' })));
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (ereignis) => {
  ereignis.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(VORSILBE) && name !== ZWISCHENSPEICHER) await caches.delete(name);
      }
      await sw.clients.claim();
    })(),
  );
});

// Die App fragt nach der Version, um zu merken, dass sie selbst noch die alte ist.
sw.addEventListener('message', (ereignis) => {
  if (ereignis.data === 'version') ereignis.ports[0]?.postMessage(VERSION);
});

sw.addEventListener('fetch', (ereignis) => {
  const anfrage = ereignis.request;
  if (anfrage.method !== 'GET' || new URL(anfrage.url).origin !== sw.location.origin) return;
  ereignis.respondWith(ausDemZwischenspeicher(anfrage));
});

/**
 * @param {Request} anfrage
 * @returns {Promise<Response>}
 */
async function ausDemZwischenspeicher(anfrage) {
  const cache = await caches.open(ZWISCHENSPEICHER);
  const treffer =
    (await cache.match(anfrage, { ignoreSearch: true })) ??
    (anfrage.mode === 'navigate' ? await cache.match('index.html') : undefined);
  return treffer ?? fetch(anfrage);
}
