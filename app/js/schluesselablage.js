// @ts-check
/**
 * Bewahrt den Schlüssel des Abgleichs auf dem Gerät auf (8a), damit die Passphrase nur einmal je Gerät nötig ist.
 * Abgelegt wird der nicht auslesbare Schlüssel, nie die Passphrase. Eigene Datenbank: Geht mit dem Schlüssel etwas
 * schief, startet die App trotzdem, und die Reisen sind nicht betroffen.
 */

/**
 * @typedef {object} Schluesselablage
 * @property {(salt: string) => Promise<CryptoKey | undefined>} laden Schlüssel zum Salt der Metadatei; ohne Eintrag ist
 *   die Passphrase neu einzugeben, auch wenn die Metadatei inzwischen eine andere ist.
 * @property {(salt: string, schluessel: CryptoKey) => Promise<void>} ablegen
 */

const NAME = 'reisekasse-schluessel';
const VERSION = 1;
const SPEICHER = 'schluessel';

/** @returns {Promise<Schluesselablage>} */
export async function schluesselablageOeffnen() {
  /** @type {IDBDatabase} */
  const db = await new Promise((fertig, fehler) => {
    const anfrage = indexedDB.open(NAME, VERSION);
    anfrage.onupgradeneeded = () => {
      anfrage.result.createObjectStore(SPEICHER);
    };
    anfrage.onsuccess = () => fertig(anfrage.result);
    anfrage.onerror = () => fehler(new Error('Der Speicher für den Schlüssel lässt sich nicht öffnen.'));
  });
  return {
    laden(salt) {
      return new Promise((fertig, fehler) => {
        const anfrage = db.transaction(SPEICHER, 'readonly').objectStore(SPEICHER).get(salt);
        anfrage.onsuccess = () => fertig(anfrage.result instanceof CryptoKey ? anfrage.result : undefined);
        anfrage.onerror = () => fehler(new Error('Der Schlüssel lässt sich nicht lesen.'));
      });
    },
    ablegen(salt, schluessel) {
      return new Promise((fertig, fehler) => {
        const transaktion = db.transaction(SPEICHER, 'readwrite');
        transaktion.objectStore(SPEICHER).put(schluessel, salt);
        transaktion.oncomplete = () => fertig();
        transaktion.onerror = () => fehler(new Error('Der Schlüssel ließ sich nicht speichern.'));
        transaktion.onabort = () => fehler(new Error('Der Schlüssel ließ sich nicht speichern, vielleicht ist der Speicher voll.'));
      });
    },
  };
}
