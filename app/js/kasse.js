// @ts-check
/**
 * Zustand der App und alle Änderungen daran. Jede Änderung wird sofort gespeichert.
 * Kennt weder Oberfläche noch IndexedDB direkt, damit Tests sie mit einem Speicher im Arbeitsspeicher prüfen können.
 */
import { istBuchung, istPerson, istReise } from './eintraege.js';

/** @typedef {import('./eintraege.js').Person} Person */
/** @typedef {import('./eintraege.js').Reise} Reise */
/** @typedef {import('./eintraege.js').Buchung} Buchung */
/** @typedef {import('./eintraege.js').Umgebung} Umgebung */
/** @typedef {import('./datenbank.js').Datenbank} Datenbank */

/**
 * Einstellungen nur dieses Geräts; sie werden nie abgeglichen.
 * @typedef {object} Einstellungen
 * @property {'geraet'} schluessel
 * @property {string} geraetId
 * @property {string | null} aktiveReiseId
 * @property {Record<string, string>} ichBin Je Reise die Person, die dieses Gerät benutzt.
 * @property {Record<string, string>} zuletztZahler Je Reise, wer zuletzt bezahlt hat.
 */

/** Fehler bei einer Eingabe, mit Meldung für die Oberfläche. */
export class KassenFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'KassenFehler';
  }
}

/**
 * @template T
 * @param {Datenbank} db
 * @param {import('./datenbank.js').Speichername} speicher
 * @param {(o: unknown) => o is T} istGueltig
 * @param {string} bezeichnung
 * @param {string[]} hinweise
 * @returns {Promise<T[]>}
 */
async function gueltigeLaden(db, speicher, istGueltig, bezeichnung, hinweise) {
  const alle = await db.alle(speicher);
  const gueltig = alle.filter(istGueltig);
  const kaputt = alle.length - gueltig.length;
  if (kaputt > 0) hinweise.push(`${kaputt} beschädigte ${bezeichnung} übersprungen.`);
  return gueltig;
}

/**
 * Lädt alles aus dem Speicher. Beim ersten Start wird eine Gerätekennung angelegt.
 * @param {Datenbank} db
 * @param {Umgebung} umgebung
 */
export async function kasseLaden(db, umgebung) {
  /** @type {string[]} */
  const hinweise = [];
  const personen = await gueltigeLaden(db, 'personen', istPerson, 'Personen', hinweise);
  const reisen = await gueltigeLaden(db, 'reisen', istReise, 'Reisen', hinweise);
  const buchungen = await gueltigeLaden(db, 'buchungen', istBuchung, 'Ausgaben', hinweise);

  const gespeichert = (await db.alle('einstellungen')).find(
    (e) => typeof e === 'object' && e !== null && 'schluessel' in e && e.schluessel === 'geraet',
  );
  /** @type {Einstellungen} */
  let einstellungen;
  if (istEinstellungen(gespeichert)) {
    einstellungen = gespeichert;
  } else {
    einstellungen = { schluessel: 'geraet', geraetId: umgebung.neueId(), aktiveReiseId: null, ichBin: {}, zuletztZahler: {} };
    await db.schreibe('einstellungen', einstellungen);
  }
  return new Kasse(db, umgebung, einstellungen, personen, reisen, buchungen, hinweise);
}

/** @param {unknown} o @returns {o is Einstellungen} */
function istEinstellungen(o) {
  if (typeof o !== 'object' || o === null) return false;
  const e = /** @type {Record<string, unknown>} */ (o);
  return (
    typeof e.geraetId === 'string' &&
    (e.aktiveReiseId === null || typeof e.aktiveReiseId === 'string') &&
    typeof e.ichBin === 'object' &&
    e.ichBin !== null &&
    typeof e.zuletztZahler === 'object' &&
    e.zuletztZahler !== null
  );
}

export class Kasse {
  /**
   * @param {Datenbank} db
   * @param {Umgebung} umgebung
   * @param {Einstellungen} einstellungen
   * @param {Person[]} personen
   * @param {Reise[]} reisen
   * @param {Buchung[]} buchungen
   * @param {string[]} hinweise Meldungen vom Laden, zum Anzeigen.
   */
  constructor(db, umgebung, einstellungen, personen, reisen, buchungen, hinweise) {
    this.db = db;
    this.umgebung = umgebung;
    this.einstellungen = einstellungen;
    /** Alle Personen, auch gelöschte, nach ID. */
    this.personen = new Map(personen.map((p) => [p.id, p]));
    /** @private */
    this.alleReisen = new Map(reisen.map((r) => [r.id, r]));
    /** @private */
    this.alleBuchungen = new Map(buchungen.map((b) => [b.id, b]));
    this.hinweise = hinweise;
  }

  /**
   * Nicht gelöschte Reisen, neueste zuerst.
   * @returns {Reise[]}
   */
  reisen() {
    return [...this.alleReisen.values()]
      .filter((r) => !r.deleted)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }

  /**
   * Die gewählte Reise oder, falls keine gewählt ist, die neueste.
   * @returns {Reise | undefined}
   */
  aktiveReise() {
    const gewaehlt = this.einstellungen.aktiveReiseId ? this.alleReisen.get(this.einstellungen.aktiveReiseId) : undefined;
    return gewaehlt && !gewaehlt.deleted ? gewaehlt : this.reisen()[0];
  }
}
