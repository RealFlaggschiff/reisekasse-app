// @ts-check
/**
 * Einstieg der App: meldet den Service Worker an, öffnet den Speicher und zeigt die Oberfläche.
 */
import { datenbankOeffnen, dauerhaftenSpeicherAnfordern } from './datenbank.js';
import { kasseLaden } from './kasse.js';
import { kursdienstLaden } from './kurse.js';
import { oberflaecheStarten } from './ui/app.js';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((fehler) => {
    console.warn('Offline-Betrieb nicht verfügbar:', fehler);
  });
}

/** Echte Uhr und echter Zufall; Tests ersetzen beides. */
const umgebung = { jetzt: () => new Date(), neueId: () => crypto.randomUUID() };

const wurzel = document.getElementById('app');

async function starten() {
  if (!wurzel) return;
  const db = await datenbankOeffnen();
  const kasse = await kasseLaden(db, umgebung);
  const kurse = await kursdienstLaden(db, umgebung.jetzt, (url, optionen) => fetch(url, optionen));
  dauerhaftenSpeicherAnfordern().catch((fehler) => console.warn('Dauerhafter Speicher nicht verfügbar:', fehler));
  oberflaecheStarten(wurzel, kasse, kurse, umgebung.jetzt);
}

starten().catch((fehler) => {
  const meldung = document.createElement('p');
  meldung.className = 'fehler';
  meldung.textContent = `Die Reisekasse konnte nicht starten: ${fehler instanceof Error ? fehler.message : String(fehler)}`;
  wurzel?.replaceChildren(meldung);
  console.error(fehler);
});
