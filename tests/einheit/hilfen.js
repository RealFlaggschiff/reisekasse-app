// @ts-check
/**
 * Gemeinsame Hilfen für die Tests: feste Uhr, vorhersagbare IDs und ein Speicher im Arbeitsspeicher statt IndexedDB.
 */

/**
 * Umgebung mit fester, auf Wunsch weiterlaufender Uhr und fortlaufenden IDs.
 * @param {string} [start] Zeitpunkt als ISO-Text.
 */
export function testUmgebung(start = '2026-12-20T10:00:00.000Z') {
  let zeit = new Date(start).getTime();
  let zaehler = 0;
  return {
    jetzt: () => new Date(zeit),
    neueId: () => `id-${String(++zaehler).padStart(3, '0')}`,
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
  return {
    daten,
    async alle(speicher) {
      return [...(daten[speicher]?.values() ?? [])].map((o) => structuredClone(o));
    },
    async schreibe(speicher, objekt) {
      const schluessel = 'schluessel' in objekt ? objekt.schluessel : 'id' in objekt ? objekt.id : undefined;
      if (typeof schluessel !== 'string') throw new Error('Objekt ohne Schlüssel');
      daten[speicher]?.set(schluessel, structuredClone(objekt));
    },
  };
}
