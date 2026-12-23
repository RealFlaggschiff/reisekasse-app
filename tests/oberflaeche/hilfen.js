// @ts-check
/**
 * Gemeinsame Schritte der Oberflächentests.
 */
import { webcrypto } from 'node:crypto';
import { abgleichLaden } from '../../app/js/abgleich.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { ZUGANG } from '../einheit/falsches-github.js';
import { speicherImArbeitsspeicher, testUmgebung } from '../einheit/hilfen.js';

export const EINRICHTUNG = { ...ZUGANG, tokenBis: '', passphrase: 'vier bunte Käfer wandern' };

/**
 * Das zweite Handy läuft in Node, mit denselben Modulen und demselben nachgebauten GitHub, schon eingerichtet.
 * @param {{ abrufen: import('../../app/js/github.js').Abrufen }} github
 */
export async function zweitesHandy(github) {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung(new Date().toISOString(), 'zweites');
  const kasse = await kasseLaden(db, umgebung);
  /** @type {Map<string, CryptoKey>} */
  const schluessel = new Map();
  const abgleich = await abgleichLaden({
    kasse,
    db,
    abrufen: github.abrufen,
    ablageOeffnen: async () => ({ laden: async (s) => schluessel.get(s), ablegen: async (s, k) => void schluessel.set(s, k) }),
    jetzt: umgebung.jetzt,
    zufall: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
    pause: async () => {},
    spaeter: () => () => {},
    beiNeuem: () => {},
  });
  await abgleich.einrichten(EINRICHTUNG);
  return { kasse, abgleich, umgebung, schluessel };
}

/**
 * Legt über die Oberfläche eine Reise an.
 * @param {import('./edge.js').Seite} seite
 * @param {string} name
 * @param {string[]} personen
 */
export async function reiseAnlegen(seite, name, personen) {
  await seite.fuelle('#reise-name', name);
  for (const person of personen) {
    await seite.fuelle('#person-name', person);
    await seite.tippe('#person-hinzufuegen');
  }
  await seite.tippe('#reise-anlegen');
  await seite.warteAufElement('#neue-ausgabe');
}

/**
 * Tippt auf den Auswahlknopf mit diesem Text innerhalb eines Bereichs.
 * @param {import('./edge.js').Seite} seite
 * @param {string} bereich Selektor des Bereichs, z. B. `#fuer`.
 * @param {string} text
 */
export async function chipTippen(seite, bereich, text) {
  const suche = `[...document.querySelectorAll('${bereich} .chip')].findIndex((e) => e.textContent === ${JSON.stringify(text)})`;
  await seite.warte(`${suche} >= 0`);
  const index = await seite.werte(suche);
  await seite.tippe(`${bereich} .chip:nth-child(${index + 1})`);
}

/**
 * Wählt eine Währung über Suchfeld und Treffer.
 * @param {import('./edge.js').Seite} seite
 * @param {string} feld Selektor des Knopfs, z. B. `#waehrung`.
 * @param {string} code
 */
export async function waehrungWaehlen(seite, feld, code) {
  await seite.tippe(feld);
  await seite.fuelle(`${feld}-suche input`, code);
  await seite.tippe(`${feld}-suche button[data-code="${code}"]`);
}

/**
 * Namen der gedrückten Auswahlknöpfe in einem Bereich; wartet, bis der Bereich gezeichnet ist.
 * @param {import('./edge.js').Seite} seite
 * @param {string} bereich
 * @returns {Promise<string[]>}
 */
export async function gewaehlt(seite, bereich) {
  await seite.warteAufElement(`${bereich} .chip`);
  return seite.werte(`[...document.querySelectorAll('${bereich} .chip[aria-pressed="true"]')].map((e) => e.textContent)`);
}
