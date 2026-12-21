// @ts-check
/**
 * Anbindung an IndexedDB im Browser. Alle Daten bleiben auf dem Gerät.
 */

/** @typedef {'personen' | 'reisen' | 'buchungen' | 'einstellungen'} Speichername */

/**
 * Was der Rest der App vom Speicher braucht. Tests ersetzen das durch einen Speicher im Arbeitsspeicher.
 * @typedef {object} Datenbank
 * @property {(speicher: Speichername) => Promise<unknown[]>} alle
 * @property {(speicher: Speichername, objekt: object) => Promise<void>} schreibe
 * @property {(eintraege: { speicher: Speichername, objekt: object }[]) => Promise<void>} schreibeMehrere
 *   Schreibt alles in einem Schritt: ganz oder gar nicht.
 */

const NAME = 'reisekasse';
const VERSION = 1;

/**
 * Öffnet die Datenbank und legt beim ersten Mal die Speicher an.
 * @returns {Promise<Datenbank>}
 */
export async function datenbankOeffnen() {
  /** @type {IDBDatabase} */
  const db = await new Promise((fertig, fehler) => {
    const anfrage = indexedDB.open(NAME, VERSION);
    anfrage.onupgradeneeded = () => {
      const d = anfrage.result;
      for (const speicher of ['personen', 'reisen', 'buchungen']) {
        if (!d.objectStoreNames.contains(speicher)) d.createObjectStore(speicher, { keyPath: 'id' });
      }
      if (!d.objectStoreNames.contains('einstellungen')) d.createObjectStore('einstellungen', { keyPath: 'schluessel' });
    };
    anfrage.onsuccess = () => fertig(anfrage.result);
    anfrage.onerror = () => fehler(new Error('Der Speicher im Browser lässt sich nicht öffnen.'));
    anfrage.onblocked = () => fehler(new Error('Die Reisekasse ist noch in einem anderen Fenster offen.'));
  });

  return {
    alle(speicher) {
      return new Promise((fertig, fehler) => {
        const anfrage = db.transaction(speicher, 'readonly').objectStore(speicher).getAll();
        anfrage.onsuccess = () => fertig(anfrage.result);
        anfrage.onerror = () => fehler(new Error('Lesen aus dem Speicher fehlgeschlagen.'));
      });
    },
    schreibe(speicher, objekt) {
      return new Promise((fertig, fehler) => {
        const transaktion = db.transaction(speicher, 'readwrite');
        transaktion.objectStore(speicher).put(objekt);
        transaktion.oncomplete = () => fertig();
        transaktion.onerror = () => fehler(new Error('Speichern fehlgeschlagen.'));
        transaktion.onabort = () => fehler(new Error('Speichern abgebrochen, vielleicht ist der Speicher voll.'));
      });
    },
    schreibeMehrere(eintraege) {
      const speicher = [...new Set(eintraege.map((e) => e.speicher))];
      if (speicher.length === 0) return Promise.resolve();
      return new Promise((fertig, fehler) => {
        const transaktion = db.transaction(speicher, 'readwrite');
        for (const { speicher: name, objekt } of eintraege) transaktion.objectStore(name).put(objekt);
        transaktion.oncomplete = () => fertig();
        transaktion.onerror = () => fehler(new Error('Speichern fehlgeschlagen.'));
        transaktion.onabort = () => fehler(new Error('Speichern abgebrochen, vielleicht ist der Speicher voll.'));
      });
    },
  };
}

/**
 * Bittet den Browser, die Daten nicht bei Platzmangel zu löschen. Antwortet nicht jeder Browser mit Ja.
 * @returns {Promise<boolean>}
 */
export async function dauerhaftenSpeicherAnfordern() {
  return navigator.storage?.persist ? navigator.storage.persist() : false;
}
