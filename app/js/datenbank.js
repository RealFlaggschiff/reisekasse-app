// @ts-check
/**
 * Anbindung an IndexedDB im Browser. Alle Daten bleiben auf dem Gerät.
 */
import { neuerAls } from './sicherung.js';

/** @typedef {'personen' | 'reisen' | 'buchungen' | 'einstellungen'} Speichername */

/**
 * Was der Rest der App vom Speicher braucht. Tests ersetzen das durch einen Speicher im Arbeitsspeicher.
 * @typedef {object} Datenbank
 * @property {(speicher: Speichername) => Promise<unknown[]>} alle
 * @property {(speicher: Speichername, objekt: object) => Promise<void>} schreibe
 * @property {(eintraege: { speicher: Speichername, objekt: object }[], entfernen?: { speicher: Datenspeicher, id: string }[]) => Promise<void>} schreibeMehrere
 *   Schreibt alles in einem Schritt: ganz oder gar nicht. Im selben Schritt verschwinden die Einträge aus `entfernen`.
 * @property {(eintraege: { speicher: Datenspeicher, objekt: import('./eintraege.js').Kopf }[]) => Promise<void>} schreibeNeuere
 *   Wie `schreibeMehrere`, lässt aber jeden Eintrag stehen, der im Speicher schon neuer ist. Verglichen wird beim Schreiben
 *   selbst, damit der Abgleich nichts überschreibt, was der Nutzer im selben Moment speichert.
 */

/** @typedef {Exclude<Speichername, 'einstellungen'>} Datenspeicher */

/**
 * Ruft nach jeder Änderung an Personen, Reisen oder Buchungen `melden` auf, damit der Abgleich davon erfährt.
 * @param {Datenbank} db
 * @param {() => void} melden
 * @returns {Datenbank}
 */
export function mitAenderungsmeldung(db, melden) {
  return {
    alle: (speicher) => db.alle(speicher),
    async schreibe(speicher, objekt) {
      await db.schreibe(speicher, objekt);
      if (speicher !== 'einstellungen') melden();
    },
    async schreibeMehrere(eintraege, entfernen = []) {
      await db.schreibeMehrere(eintraege, entfernen);
      if (entfernen.length > 0 || eintraege.some((e) => e.speicher !== 'einstellungen')) melden();
    },
    async schreibeNeuere(eintraege) {
      await db.schreibeNeuere(eintraege);
      if (eintraege.length > 0) melden();
    },
  };
}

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
    schreibeMehrere(eintraege, entfernen = []) {
      const speicher = [...new Set([...eintraege, ...entfernen].map((e) => e.speicher))];
      if (speicher.length === 0) return Promise.resolve();
      return new Promise((fertig, fehler) => {
        const transaktion = db.transaction(speicher, 'readwrite');
        for (const { speicher: name, objekt } of eintraege) transaktion.objectStore(name).put(objekt);
        for (const { speicher: name, id } of entfernen) transaktion.objectStore(name).delete(id);
        transaktion.oncomplete = () => fertig();
        transaktion.onerror = () => fehler(new Error('Speichern fehlgeschlagen.'));
        transaktion.onabort = () => fehler(new Error('Speichern abgebrochen, vielleicht ist der Speicher voll.'));
      });
    },
    schreibeNeuere(eintraege) {
      const speicher = [...new Set(eintraege.map((e) => e.speicher))];
      if (speicher.length === 0) return Promise.resolve();
      return new Promise((fertig, fehler) => {
        const transaktion = db.transaction(speicher, 'readwrite');
        for (const { speicher: name, objekt } of eintraege) {
          const ablage = transaktion.objectStore(name);
          const anfrage = ablage.get(objekt.id);
          anfrage.onsuccess = () => {
            if (!anfrage.result || !neuerAls(anfrage.result, objekt)) ablage.put(objekt);
          };
        }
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
