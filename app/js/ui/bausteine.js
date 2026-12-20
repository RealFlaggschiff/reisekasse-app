// @ts-check
/**
 * Bausteine, die mehrere Ansichten brauchen.
 */
import { KassenFehler } from '../kasse.js';
import { h } from './dom.js';

/**
 * Führt eine Änderung aus und zeigt eine Eingabe-Meldung im Fehlerfeld statt abzustürzen.
 * Unerwartete Fehler werden zusätzlich in der Konsole protokolliert.
 * @param {HTMLElement} fehlerfeld
 * @param {() => Promise<void>} aktion
 */
export async function ausfuehren(fehlerfeld, aktion) {
  fehlerfeld.textContent = '';
  try {
    await aktion();
  } catch (fehler) {
    if (fehler instanceof KassenFehler) {
      fehlerfeld.textContent = fehler.message;
    } else {
      fehlerfeld.textContent = 'Das hat nicht geklappt. Bitte noch einmal versuchen.';
      console.error(fehler);
    }
  }
}

/**
 * Auswahlliste der Währungen.
 * @param {string} id
 * @param {string} gewaehlt
 * @param {{ code: string, name: string }[]} liste
 */
export function waehrungsAuswahl(id, gewaehlt, liste) {
  return h(
    'select',
    { id },
    liste.map(({ code, name }) => h('option', { value: code, selected: code === gewaehlt }, `${code} – ${name}`)),
  );
}
