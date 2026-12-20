// @ts-check
/**
 * Wechselkurse von api.frankfurter.dev (R3). An den Dienst gehen nur zwei Währungscodes und ein Datum, nie Ausgabendaten.
 * Abgerufene Kurse werden auf dem Gerät zwischengespeichert, damit sie offline als Vorschlag dienen.
 */
import { heute, istKalendertag } from './datum.js';
import { GeldFehler, kursAusZahl } from './geld.js';

const DIENST = 'https://api.frankfurter.dev/v2/rate';
const ZEITLIMIT_MS = 8000;
const SCHLUESSEL = 'kurse';

/**
 * Wie `fetch`, aber nur mit dem, was der Kursabruf braucht; Tests ersetzen es.
 * @typedef {(url: string, optionen: { signal: AbortSignal }) => Promise<{ ok: boolean, status: number, json(): Promise<unknown> }>} Abrufen
 */

/**
 * Ein Kurs mit Herkunft. `alt` heißt: kein aktueller Abruf möglich, das ist der letzte bekannte Kurs.
 * @typedef {object} Kursauskunft
 * @property {string} kurs Einheiten der Fremdwährung je 1 Einheit Basiswährung, z. B. „36.608“.
 * @property {'EZB' | 'Frankfurter' | ''} quelle Leer bei gleicher Währung.
 * @property {string} kursDatum Tag, für den die Quelle den Kurs veröffentlicht hat.
 * @property {boolean} alt
 */

/**
 * @typedef {object} GemerkterKurs
 * @property {string} basis
 * @property {string} fremd
 * @property {string} datum Abgefragter Tag.
 * @property {string} kurs
 * @property {'EZB' | 'Frankfurter'} quelle
 * @property {string} kursDatum
 */

/** Kein Kurs zu bekommen, mit Meldung für die Oberfläche. */
export class KursFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'KursFehler';
  }
}

/** Antwort des Dienstes, an der sich nichts mehr ändert: kein Kurs oder unbekannte Währung. */
class KeinKurs extends Error {}

/**
 * Lädt die gemerkten Kurse. Der Zwischenspeicher ist nur eine Hilfe: Kaputte Einträge werden still verworfen
 * und beim nächsten Abruf ersetzt.
 * @param {import('./datenbank.js').Datenbank} db
 * @param {() => Date} jetzt
 * @param {Abrufen} abrufen
 */
export async function kursdienstLaden(db, jetzt, abrufen) {
  const gespeichert = (await db.alle('einstellungen')).find(
    (e) => typeof e === 'object' && e !== null && 'schluessel' in e && e.schluessel === SCHLUESSEL,
  );
  /** @type {Map<string, GemerkterKurs>} */
  const kurse = new Map();
  const eintraege = typeof gespeichert === 'object' && gespeichert !== null && 'eintraege' in gespeichert ? gespeichert.eintraege : null;
  if (typeof eintraege === 'object' && eintraege !== null) {
    for (const [schluessel, wert] of Object.entries(eintraege)) {
      if (istGemerkterKurs(wert) && schluessel === kursSchluessel(wert.basis, wert.fremd, wert.datum)) kurse.set(schluessel, wert);
    }
  }
  return new Kursdienst(db, jetzt, abrufen, kurse);
}

export class Kursdienst {
  /**
   * @param {import('./datenbank.js').Datenbank} db
   * @param {() => Date} jetzt
   * @param {Abrufen} abrufen
   * @param {Map<string, GemerkterKurs>} kurse
   */
  constructor(db, jetzt, abrufen, kurse) {
    /** @private */
    this.db = db;
    /** @private */
    this.jetzt = jetzt;
    /** @private */
    this.abrufen = abrufen;
    /** @private */
    this.kurse = kurse;
  }

  /**
   * Kurs für eine Ausgabe am `datum`: gemerkt, sonst von der EZB, sonst aus anderen Zentralbanken,
   * sonst der letzte bekannte Kurs. Gibt es gar keinen, kommt ein `KursFehler`.
   * @param {string} basis
   * @param {string} fremd
   * @param {string} datum
   * @returns {Promise<Kursauskunft>}
   */
  async kurs(basis, fremd, datum) {
    for (const code of [basis, fremd]) {
      if (!/^[A-Z]{3}$/.test(code)) throw new KursFehler(`Die Währung „${code}“ ist unbekannt.`);
    }
    if (!istKalendertag(datum)) throw new KursFehler('Das Datum ist ungültig.');
    if (basis === fremd) return { kurs: '1', quelle: '', kursDatum: datum, alt: false };

    const heuteTag = heute(this.jetzt());
    const tag = datum > heuteTag ? heuteTag : datum;
    const gemerkt = this.kurse.get(kursSchluessel(basis, fremd, tag));
    if (gemerkt) return auskunft(gemerkt, false);

    try {
      const neu = await this.abrufenMitErsatz(basis, fremd, tag);
      // Ein Kurs ist endgültig, wenn der Tag vorbei ist oder die Quelle schon den Kurs des Tages hat.
      if (tag < heuteTag || neu.kursDatum === tag) await this.merken(neu);
      return auskunft(neu, false);
    } catch (fehler) {
      const meldung = meldungZu(fehler, fremd);
      const letzter = [...this.kurse.values()]
        .filter((k) => k.basis === basis && k.fremd === fremd)
        .sort((a, b) => (a.kursDatum < b.kursDatum ? 1 : a.kursDatum > b.kursDatum ? -1 : 0))[0];
      if (letzter) return auskunft(letzter, true);
      throw new KursFehler(meldung);
    }
  }

  /**
   * @private
   * @param {string} basis
   * @param {string} fremd
   * @param {string} tag
   * @returns {Promise<GemerkterKurs>}
   */
  async abrufenMitErsatz(basis, fremd, tag) {
    const url = `${DIENST}/${basis}/${fremd}?date=${tag}`;
    try {
      return await this.abrufenEinmal(`${url}&providers=ecb`, basis, fremd, tag, 'EZB');
    } catch (fehler) {
      if (!(fehler instanceof KeinKurs)) throw fehler;
      return this.abrufenEinmal(url, basis, fremd, tag, 'Frankfurter');
    }
  }

  /**
   * @private
   * @param {string} url
   * @param {string} basis
   * @param {string} fremd
   * @param {string} tag
   * @param {'EZB' | 'Frankfurter'} quelle
   * @returns {Promise<GemerkterKurs>}
   */
  async abrufenEinmal(url, basis, fremd, tag, quelle) {
    const antwort = await this.abrufen(url, { signal: AbortSignal.timeout(ZEITLIMIT_MS) });
    if (antwort.status === 404 || antwort.status === 422) throw new KeinKurs();
    if (!antwort.ok) throw new KursFehler('Der Kursdienst hat gerade eine Störung.');
    const daten = await antwort.json().catch((/** @type {unknown} */ fehler) => {
      if (fehler instanceof SyntaxError) throw new KursFehler('Die Antwort des Kursdienstes ist unbrauchbar.');
      throw fehler;
    });
    if (
      typeof daten !== 'object' ||
      daten === null ||
      !('rate' in daten && 'date' in daten && 'base' in daten && 'quote' in daten) ||
      typeof daten.rate !== 'number' ||
      typeof daten.date !== 'string' ||
      !istKalendertag(daten.date) ||
      daten.base !== basis ||
      daten.quote !== fremd
    ) {
      throw new KursFehler('Die Antwort des Kursdienstes ist unbrauchbar.');
    }
    let kurs;
    try {
      kurs = kursAusZahl(daten.rate);
    } catch (fehler) {
      if (fehler instanceof GeldFehler) throw new KursFehler('Die Antwort des Kursdienstes ist unbrauchbar.');
      throw fehler;
    }
    return { basis, fremd, datum: tag, kurs, quelle, kursDatum: daten.date };
  }

  /**
   * @private
   * @param {GemerkterKurs} kurs
   */
  async merken(kurs) {
    this.kurse.set(kursSchluessel(kurs.basis, kurs.fremd, kurs.datum), kurs);
    await this.db.schreibe('einstellungen', { schluessel: SCHLUESSEL, eintraege: Object.fromEntries(this.kurse) });
  }
}

/**
 * @param {string} basis
 * @param {string} fremd
 * @param {string} datum
 */
function kursSchluessel(basis, fremd, datum) {
  return `${basis}-${fremd}-${datum}`;
}

/**
 * @param {GemerkterKurs} k
 * @param {boolean} alt
 * @returns {Kursauskunft}
 */
function auskunft(k, alt) {
  return { kurs: k.kurs, quelle: k.quelle, kursDatum: k.kursDatum, alt };
}

/**
 * Meldung für einen fehlgeschlagenen Abruf. Unerwartete Fehler werden weitergereicht.
 * @param {unknown} fehler
 * @param {string} fremd
 */
function meldungZu(fehler, fremd) {
  if (fehler instanceof KursFehler) return fehler.message;
  if (fehler instanceof KeinKurs) return `Der Kursdienst hat keinen Kurs für ${fremd}. Bitte den Kurs eingeben.`;
  if (fehler instanceof DOMException && (fehler.name === 'TimeoutError' || fehler.name === 'AbortError')) {
    return 'Der Kursdienst antwortet nicht. Bitte den Kurs eingeben oder später noch einmal versuchen.';
  }
  // fetch meldet fehlendes Netz und vom Browser blockierte Anfragen als TypeError.
  if (fehler instanceof TypeError) return 'Keine Verbindung zum Kursdienst. Bitte den Kurs eingeben.';
  throw fehler;
}

/** @param {unknown} o @returns {o is GemerkterKurs} */
function istGemerkterKurs(o) {
  if (typeof o !== 'object' || o === null) return false;
  const k = /** @type {Record<string, unknown>} */ (o);
  return (
    typeof k.basis === 'string' &&
    typeof k.fremd === 'string' &&
    typeof k.datum === 'string' &&
    istKalendertag(k.datum) &&
    typeof k.kurs === 'string' &&
    /^\d+(\.\d+)?$/.test(k.kurs) &&
    (k.quelle === 'EZB' || k.quelle === 'Frankfurter') &&
    typeof k.kursDatum === 'string' &&
    istKalendertag(k.kursDatum)
  );
}
