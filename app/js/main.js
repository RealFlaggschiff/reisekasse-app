// @ts-check
/**
 * Einstieg der App: meldet den Service Worker an, öffnet den Speicher und zeigt die Oberfläche.
 */
import { datenbankOeffnen, dauerhaftenSpeicherAnfordern } from './datenbank.js';
import { kasseLaden } from './kasse.js';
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
  const kasse = await kasseLaden(await datenbankOeffnen(), umgebung);
  dauerhaftenSpeicherAnfordern().catch((fehler) => console.warn('Dauerhafter Speicher nicht verfügbar:', fehler));
  oberflaecheStarten(wurzel, kasse);
}

starten().catch((fehler) => {
  const meldung = document.createElement('p');
  meldung.className = 'fehler';
  meldung.textContent = `Die Reisekasse konnte nicht starten: ${fehler instanceof Error ? fehler.message : String(fehler)}`;
  wurzel?.replaceChildren(meldung);
  console.error(fehler);
});
