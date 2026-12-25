// @ts-check
/**
 * Einstieg der App: meldet den Service Worker an, öffnet den Speicher und zeigt die Oberfläche.
 */
import { abgleichLaden } from './abgleich.js';
import { datenbankOeffnen, dauerhaftenSpeicherAnfordern, mitAenderungsmeldung } from './datenbank.js';
import { kasseLaden } from './kasse.js';
import { kursdienstLaden } from './kurse.js';
import { schluesselablageOeffnen } from './schluesselablage.js';
import { oberflaecheStarten } from './ui/app.js';
import { neueVersionBeobachten } from './ui/version.js';

/** Echte Uhr und echter Zufall; Tests ersetzen beides. */
const umgebung = { jetzt: () => new Date(), neueId: () => crypto.randomUUID() };

const wurzel = document.getElementById('app');

if (wurzel && 'serviceWorker' in navigator) {
  neueVersionBeobachten(navigator.serviceWorker, wurzel).catch((fehler) => {
    console.warn('Offline-Betrieb nicht verfügbar:', fehler);
  });
}

async function starten() {
  if (!wurzel) return;
  const db = await datenbankOeffnen();
  /** @type {import('./abgleich.js').Abgleich | null} */
  let abgleich = null;
  const kasse = await kasseLaden(
    mitAenderungsmeldung(db, () => abgleich?.aenderungMelden()),
    umgebung,
  );
  const kurse = await kursdienstLaden(db, umgebung.jetzt, (url, optionen) => fetch(url, optionen));
  dauerhaftenSpeicherAnfordern().catch((fehler) => console.warn('Dauerhafter Speicher nicht verfügbar:', fehler));

  /** Gibt es erst, wenn die Oberfläche steht. */
  let auffrischen = () => {};
  // Ohne Einrichtung macht der Abgleich nichts und fragt nirgends an.
  const laufend = await abgleichLaden({
    kasse,
    db,
    abrufen: (url, optionen) => fetch(url, optionen),
    ablageOeffnen: schluesselablageOeffnen,
    jetzt: umgebung.jetzt,
    zufall: (anzahl) => crypto.getRandomValues(new Uint8Array(anzahl)),
    pause: (ms) => new Promise((fertig) => setTimeout(fertig, ms)),
    spaeter: (tun, ms) => {
      const uhr = setTimeout(tun, ms);
      return () => clearTimeout(uhr);
    },
    beiNeuem: () => auffrischen(),
  });
  abgleich = laufend;
  ({ auffrischen } = oberflaecheStarten(wurzel, kasse, kurse, laufend, umgebung.jetzt));
  window.addEventListener('online', () => void laufend.anstossen());
  // Eine App vom Home-Bildschirm startet beim Öffnen oft nicht neu. Beim Weglegen geht so auch die letzte Änderung noch hoch.
  document.addEventListener('visibilitychange', () => void laufend.anstossen());
  await laufend.anstossen();
}

starten().catch((fehler) => {
  const meldung = document.createElement('p');
  meldung.className = 'fehler';
  meldung.textContent = `Die Reisekasse konnte nicht starten: ${fehler instanceof Error ? fehler.message : String(fehler)}`;
  wurzel?.replaceChildren(meldung);
  console.error(fehler);
});
