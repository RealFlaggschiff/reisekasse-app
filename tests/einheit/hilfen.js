// @ts-check
import { neuerAls } from '../../app/js/sicherung.js';

/**
 * Gemeinsame Hilfen für die Tests: feste Uhr, vorhersagbare IDs und ein Speicher im Arbeitsspeicher statt IndexedDB.
 */

/**
 * Umgebung mit fester, auf Wunsch weiterlaufender Uhr und fortlaufenden IDs.
 * @param {string} [start] Zeitpunkt als ISO-Text.
 * @param {string} [praefix] Vorsilbe der IDs; verschiedene Geräte in einem Test brauchen verschiedene.
 */
export function testUmgebung(start = '2026-12-20T10:00:00.000Z', praefix = 'id') {
  let zeit = new Date(start).getTime();
  let zaehler = 0;
  return {
    jetzt: () => new Date(zeit),
    neueId: () => `${praefix}-${String(++zaehler).padStart(3, '0')}`,
    /** @param {number} ms */
    weiter: (ms) => {
      zeit += ms;
    },
  };
}

/**
 * Speicher im Arbeitsspeicher mit derselben Schnittstelle wie die IndexedDB-Anbindung.
 * @returns {import('../../app/js/datenbank.js').Datenbank & { daten: Record<string, Map<string, object>> }}
 */
export function speicherImArbeitsspeicher() {
  /** @type {Record<string, Map<string, object>>} */
  const daten = { personen: new Map(), reisen: new Map(), buchungen: new Map(), einstellungen: new Map() };
  /** @param {object} objekt */
  const schluesselVon = (objekt) => {
    const schluessel = 'schluessel' in objekt ? objekt.schluessel : 'id' in objekt ? objekt.id : undefined;
    if (typeof schluessel !== 'string') throw new Error('Objekt ohne Schlüssel');
    return schluessel;
  };
  return {
    daten,
    async alle(speicher) {
      return [...(daten[speicher]?.values() ?? [])].map((o) => structuredClone(o));
    },
    async schreibe(speicher, objekt) {
      daten[speicher]?.set(schluesselVon(objekt), structuredClone(objekt));
    },
    async schreibeNeuere(eintraege) {
      for (const { speicher, objekt } of eintraege) {
        const da = /** @type {import('../../app/js/eintraege.js').Kopf | undefined} */ (daten[speicher]?.get(objekt.id));
        if (!da || !neuerAls(da, objekt)) daten[speicher]?.set(objekt.id, structuredClone(objekt));
      }
    },
    async schreibeMehrere(eintraege, entfernen = []) {
      // Erst alle Schlüssel prüfen, dann schreiben: wie eine Transaktion ganz oder gar nicht.
      const schluessel = eintraege.map(({ objekt }) => schluesselVon(objekt));
      eintraege.forEach(({ speicher, objekt }, i) => daten[speicher]?.set(/** @type {string} */ (schluessel[i]), structuredClone(objekt)));
      for (const { speicher, id } of entfernen) daten[speicher]?.delete(id);
    },
  };
}
