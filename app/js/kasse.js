// @ts-check
/**
 * Zustand der App und alle Änderungen daran. Jede Änderung wird sofort gespeichert.
 * Kennt weder Oberfläche noch IndexedDB direkt, damit Tests sie mit einem Speicher im Arbeitsspeicher prüfen können.
 */
import { abgeschnitten } from './altdatei.js';
import { anteileAllerBuchungen, ausgabenSumme, ausgleichBerechnen, ausgleichMitKonto, RechenFehler, saldenBerechnen, saldoZerlegen, zahlerVon } from './berechnung.js';
import { auswertungBerechnen } from './auswertung.js';
import { heute, istKalendertag, istUhrzeit, uhrzeit } from './datum.js';
import { buchungGeleert, geaendert, geloescht, istBuchung, istPerson, istReise, neuerEintrag, reiseGeleert, wiederhergestellt } from './eintraege.js';
import { betragAnzeigen, betragAusDezimal, GeldFehler, istWaehrung, umrechnen } from './geld.js';
import { neuerAls, SicherungsFehler, sicherungDateiname, sicherungErstellen as sicherungBauen, sicherungLesen } from './sicherung.js';
import { beschreibungVergleichbar, istKategorie, kategorie, kategorieAusWoertern, SONSTIGES } from './kategorien.js';

/** @typedef {import('./eintraege.js').Person} Person */
/** @typedef {import('./eintraege.js').Reise} Reise */
/** @typedef {import('./eintraege.js').ReiseWaehrung} ReiseWaehrung */
/** @typedef {import('./eintraege.js').Buchung} Buchung */
/** @typedef {import('./eintraege.js').Umgebung} Umgebung */
/** @typedef {import('./datenbank.js').Datenbank} Datenbank */
/** @typedef {import('./sicherung.js').Sicherung} Sicherung */
/** @typedef {import('./altdatei.js').Altdatei} Altdatei */

/**
 * Status einer Reise für die Reisenübersicht (6a).
 * @typedef {'laeuft' | 'ausgeglichen' | 'abgeschlossen'} ReiseStatus
 */

/** Steht in `zuletztZahler` statt einer Person, wenn zuletzt das gemeinsame Konto bezahlt hat. */
const ZAHLER_KONTO = 'konto';

/** So heißt das gemeinsame Konto überall, wo sonst ein Name steht. */
export const KONTO_NAME = 'Gemeinsames Konto';

/** Suchwort, das nur ein Betrag sein kann: Ziffern mit Komma oder Punkt, auch mitten im Tippen („12,“). */
const BETRAG_GESUCHT = /^\d+([.,]\d+)*[.,]\d*$/;

/**
 * Was eine Sicherung beim Übernehmen ändert: neue Einträge, neuere Fassungen und Einträge, die schon gleich oder neuer da sind.
 * @typedef {{ neu: number, aktualisiert: number, vorhanden: number }} SicherungsZaehlung
 */

/**
 * Was vor dem Übernehmen einer Sicherung angezeigt wird. `reisen` sind die nicht gelöschten Reisen der Sicherung, neueste zuerst,
 * mit der Anzahl ihrer Buchungen; `geloescht` heißt, dass die Reise auf diesem Gerät gelöscht ist und es bleibt.
 * @typedef {SicherungsZaehlung & { erstellt: string, reisen: { name: string, buchungen: number, geloescht: boolean }[] }} SicherungsUebersicht
 */

/**
 * Ausgaben mit gleicher Beschreibung, deren Kategorie noch niemand geprüft hat (7c). `kategorie` ist der Vorschlag;
 * `erkannt` ist falsch, wenn er nur mangels Treffer „Sonstiges“ heißt. `summe` in der Basiswährung, `datum` das neueste.
 * @typedef {{ beschreibung: string, datum: string, ids: string[], summe: number, kategorie: string, erkannt: boolean }} OffeneKategorie
 */

/**
 * Was der Nutzer beim Import aus der alten App festlegt (7b). `waehrungen` ordnet jedem Namen der Datei einen Code zu,
 * `personen` jedem Namen die ID einer vorhandenen Person; leer oder ohne Eintrag wird die Person neu angelegt.
 * @typedef {{ name: string, waehrungen: ReadonlyMap<string, string>, personen: ReadonlyMap<string, string>, abschliessen: boolean }} ImportAngaben
 */

/**
 * Was der Import übernehmen würde. `doppelt` ist die Reise, in der schon `anzahl` dieser Ausgaben stehen.
 * @typedef {object} ImportVorschau
 * @property {number} anzahl
 * @property {string | null} von
 * @property {string | null} bis
 * @property {string} basiswaehrung
 * @property {number} summe
 * @property {{ name: string, saldo: number }[]} salden
 * @property {{ beschreibung: string, grund: string }[]} uebersprungen
 * @property {{ name: string, anzahl: number } | null} doppelt
 */

/**
 * Was die Oberfläche zum Speichern einer Buchung angibt; den Basisbetrag rechnet die Kasse aus.
 * Ohne `waehrung` gilt die Basiswährung der Reise; in einer anderen Währung ist `kurs` Pflicht.
 * Ohne `zeit` oder mit leerer `zeit` hat die Buchung keine Uhrzeit.
 * Mit `kategorie` hat der Nutzer sie selbst gewählt; ohne wählt die Kasse sie aus der Beschreibung,
 * außer die bearbeitete Ausgabe hat schon eine selbst gewählte. Zahlungen haben keine Kategorie.
 * @typedef {Pick<Buchung, 'reiseId' | 'art' | 'datum' | 'beschreibung' | 'betrag' | 'bezahltVon' | 'fuerPersonen'>
 *   & { zeit?: string, waehrung?: string, kurs?: string, kategorie?: string, basiswaehrung?: string, vonKonto?: boolean, kontoInhaber?: readonly string[] }} Entwurf
 * Mit `vonKonto` hat das gemeinsame Konto bezahlt, `bezahltVon` zählt dann nicht. Eine Zahlung an das Konto nennt in
 * `fuerPersonen` alle Inhaber. `kontoInhaber` sind die Inhaber, die beim Eingeben zu sehen waren: Hat der Abgleich sie inzwischen
 * geändert, wird abgelehnt statt für andere gebucht.
 * `basiswaehrung` ist die, zu der `kurs` ermittelt wurde; hat die Reise beim Speichern eine andere, wird abgelehnt.
 */

/**
 * Einstellungen nur dieses Geräts; sie werden nie abgeglichen.
 * @typedef {object} Einstellungen
 * @property {'geraet'} schluessel
 * @property {string} geraetId
 * @property {string | null} aktiveReiseId
 * @property {Record<string, string>} ichBin Je Reise die Person, die dieses Gerät benutzt.
 * @property {Record<string, string>} zuletztZahler Je Reise, wer zuletzt bezahlt hat, oder `ZAHLER_KONTO`.
 * @property {Record<string, string>} zuletztWaehrung Je Reise die Währung der letzten Ausgabe.
 */

/** Fehler bei einer Eingabe, mit Meldung für die Oberfläche. */
export class KassenFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'KassenFehler';
  }
}

/** Eine einzelne Reise lässt sich nicht übernehmen. `grund` ist die Meldung ohne den Hinweis, was das für den Rest heißt. */
class ReiseFehler extends KassenFehler {
  /**
   * @param {string} grund
   * @param {string} reiseId
   */
  constructor(grund, reiseId) {
    super(`${grund} Es wurde nichts übernommen.`);
    this.grund = grund;
    this.reiseId = reiseId;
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
    einstellungen = { ...gespeichert, zuletztWaehrung: gespeichert.zuletztWaehrung ?? {} };
  } else {
    einstellungen = { schluessel: 'geraet', geraetId: umgebung.neueId(), aktiveReiseId: null, ichBin: {}, zuletztZahler: {}, zuletztWaehrung: {} };
    await db.schreibe('einstellungen', einstellungen);
  }
  const kasse = new Kasse(db, umgebung, einstellungen, personen, reisen, buchungen, hinweise);
  try {
    await kasse.aufraeumen();
  } catch (fehler) {
    // Ansehen und Sichern sollen trotzdem gehen; der nächste Start versucht es wieder.
    hinweise.push(`Gelöschtes ließ sich nicht aufräumen: ${fehler instanceof Error ? fehler.message : String(fehler)}`);
  }
  return kasse;
}

/**
 * Prüft gespeicherte Einstellungen. `zuletztWaehrung` darf fehlen: Es kam erst mit Stufe 3 dazu.
 * @param {unknown} o
 * @returns {o is Omit<Einstellungen, 'zuletztWaehrung'> & { zuletztWaehrung?: Record<string, string> }}
 */
function istEinstellungen(o) {
  if (typeof o !== 'object' || o === null) return false;
  const e = /** @type {Record<string, unknown>} */ (o);
  return (
    typeof e.geraetId === 'string' &&
    (e.aktiveReiseId === null || typeof e.aktiveReiseId === 'string') &&
    typeof e.ichBin === 'object' &&
    e.ichBin !== null &&
    typeof e.zuletztZahler === 'object' &&
    e.zuletztZahler !== null &&
    (e.zuletztWaehrung === undefined || (typeof e.zuletztWaehrung === 'object' && e.zuletztWaehrung !== null))
  );
}

/**
 * Setzt neue Fassungen ein, außer es kam inzwischen eine noch neuere dazu.
 * @template {import('./eintraege.js').Kopf} T
 * @param {Map<string, T>} hier
 * @param {T[]} neue
 */
function neuereMerken(hier, neue) {
  for (const n of neue) {
    const da = hier.get(n.id);
    if (!da || !neuerAls(da, n)) hier.set(n.id, n);
  }
}

/** @param {Reise} reise @param {string} was Kennung einer Person oder Code einer Währung. @returns {Reise} */
const mitEntfernt = (reise, was) => ({ ...reise, entfernt: [...(reise.entfernt ?? []).filter((e) => e !== was), was] });

/** @param {Reise} reise @param {string} was @returns {Reise} */
const ohneEntfernt = (reise, was) => (reise.entfernt?.includes(was) ? { ...reise, entfernt: reise.entfernt.filter((e) => e !== was) } : reise);

/**
 * Reise mit den Personen und Währungen, die nur eine ältere Fassung hat, außer sie wurden mit Absicht entfernt.
 * Kurse in einer anderen Basiswährung passen nicht dazu. Vom gemeinsamen Konto gilt das zuletzt geänderte,
 * außer ein Inhaber gehört nicht mehr zur Reise. Entfernte Personen kommen nur zurück, wenn Buchungen sie brauchen.
 * @param {Reise} neuere
 * @param {Reise} aeltere
 * @param {readonly Buchung[]} buchungen Buchungen der Reise nach dem Übernehmen.
 * @returns {Pick<Reise, 'personenIds' | 'waehrungen' | 'konto'> | null} null, wenn nichts fehlt
 */
function ergaenzungAus(neuere, aeltere, buchungen) {
  const entfernt = neuere.entfernt ?? [];
  const personenIds = aeltere.personenIds.filter((id) => !neuere.personenIds.includes(id) && !entfernt.includes(id));
  const vorhanden = neuere.waehrungen ?? [];
  const waehrungen =
    neuere.basiswaehrung === aeltere.basiswaehrung
      ? (aeltere.waehrungen ?? []).filter((w) => !vorhanden.some((v) => v.code === w.code) && !entfernt.includes(w.code))
      : [];
  const kontoZeit = (/** @type {Reise} */ r) => (r.konto ? (r.konto.geaendert ?? '0') : '');
  const dabei = new Set([...neuere.personenIds, ...personenIds, ...buchungen.flatMap(beteiligte)]);
  const konto = kontoZeit(aeltere) > kontoZeit(neuere) && aeltere.konto?.inhaber.every((id) => dabei.has(id)) ? aeltere.konto : undefined;
  if (personenIds.length === 0 && waehrungen.length === 0 && !konto) return null;
  return {
    personenIds: [...neuere.personenIds, ...personenIds],
    ...(waehrungen.length > 0 ? { waehrungen: [...vorhanden, ...waehrungen] } : {}),
    ...(konto ? { konto } : {}),
  };
}

/**
 * Alle, die in einer Buchung vorkommen.
 * @param {Buchung} b
 */
function beteiligte(b) {
  return [...zahlerVon(b), ...b.fuerPersonen];
}

/**
 * Alle Personen, die in nicht gelöschten Reisen oder Buchungen vorkommen.
 * @param {readonly Reise[]} reisen
 * @param {readonly Buchung[]} buchungen
 */
function gebrauchtePersonen(reisen, buchungen) {
  return new Set([...reisen.filter((r) => !r.deleted).flatMap((r) => r.personenIds), ...buchungen.filter((b) => !b.deleted).flatMap(beteiligte)]);
}

/**
 * Ob zwei Listen dieselben Personen nennen, egal in welcher Reihenfolge.
 * @param {readonly string[]} a
 * @param {readonly string[]} b
 */
function gleichePersonen(a, b) {
  return a.length === b.length && a.every((id) => b.includes(id));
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
    /** Beschädigte Einträge bleiben im Speicher; wer nur dort vorkommt, darf nicht verschwinden. @private */
    this.mitBeschaedigten = hinweise.length > 0;
    /** Zuletzt gelöschte Buchung für „Rückgängig“; im Speicher steht ihr Inhalt schon nicht mehr. @private @type {Buchung | null} */
    this.zuletztGeloescht = null;
    /** Ende des letzten Schritts aus `nacheinander`. @private @type {Promise<void>} */
    this.letzterSchritt = Promise.resolve();
  }

  /**
   * Führt Schritte nacheinander aus. Das Aufräumen soll keine Person entfernen, die gerade in eine Reise übernommen wird.
   * Ein Schritt darf keinen weiteren abwarten, sonst warten beide ewig.
   * @private
   * @template T
   * @param {() => Promise<T>} schritt
   * @returns {Promise<T>}
   */
  nacheinander(schritt) {
    const ergebnis = this.letzterSchritt.then(schritt);
    const fertig = () => {};
    // Einen Fehler bekommt, wer den Schritt gestartet hat; der nächste läuft trotzdem.
    this.letzterSchritt = ergebnis.then(fertig, fertig);
    return ergebnis;
  }

  /**
   * Entfernt, was zu nichts mehr gehört (R8): den Inhalt gelöschter Einträge, alle Buchungen gelöschter Reisen, Personen ohne Reise
   * und was sich dieses Gerät zu gelöschten Reisen gemerkt hat. Ist nichts zu tun, wird nichts geschrieben.
   */
  aufraeumen() {
    return this.nacheinander(() => this.jetztAufraeumen());
  }

  /** @private */
  async jetztAufraeumen() {
    const istGeloescht = (/** @type {string} */ reiseId) => this.alleReisen.get(reiseId)?.deleted === true;
    const anders = (/** @type {object} */ a, /** @type {object} */ b) => JSON.stringify(a) !== JSON.stringify(b);
    const alleBuchungen = [...this.alleBuchungen.values()];
    const buchungenWeg = alleBuchungen.filter((b) => istGeloescht(b.reiseId));
    const buchungen = alleBuchungen.filter((b) => b.deleted && !istGeloescht(b.reiseId) && anders(b, buchungGeleert(b))).map(buchungGeleert);
    const reisen = [...this.alleReisen.values()].filter((r) => r.deleted && anders(r, reiseGeleert(r))).map(reiseGeleert);
    const gebraucht = gebrauchtePersonen(this.reisen(), alleBuchungen.filter((b) => !istGeloescht(b.reiseId)));
    const personenWeg = this.mitBeschaedigten ? [] : [...this.personen.keys()].filter((id) => !gebraucht.has(id));

    if (buchungenWeg.length + buchungen.length + reisen.length + personenWeg.length > 0) {
      await this.db.schreibeMehrere(
        [
          ...reisen.map((objekt) => ({ speicher: /** @type {const} */ ('reisen'), objekt })),
          ...buchungen.map((objekt) => ({ speicher: /** @type {const} */ ('buchungen'), objekt })),
        ],
        [
          ...buchungenWeg.map(({ id }) => ({ speicher: /** @type {const} */ ('buchungen'), id })),
          ...personenWeg.map((id) => ({ speicher: /** @type {const} */ ('personen'), id })),
        ],
      );
      for (const r of reisen) this.alleReisen.set(r.id, r);
      for (const b of buchungen) this.alleBuchungen.set(b.id, b);
      for (const { id } of buchungenWeg) this.alleBuchungen.delete(id);
      for (const id of personenWeg) this.personen.delete(id);
    }

    const { aktiveReiseId, ichBin, zuletztZahler, zuletztWaehrung } = this.einstellungen;
    const ohneGeloeschte = (/** @type {Record<string, string>} */ jeReise) => Object.fromEntries(Object.entries(jeReise).filter(([id]) => !istGeloescht(id)));
    const gemerkt = {
      aktiveReiseId: aktiveReiseId !== null && istGeloescht(aktiveReiseId) ? null : aktiveReiseId,
      ichBin: ohneGeloeschte(ichBin),
      zuletztZahler: ohneGeloeschte(zuletztZahler),
      zuletztWaehrung: ohneGeloeschte(zuletztWaehrung),
    };
    if (anders(gemerkt, { aktiveReiseId, ichBin, zuletztZahler, zuletztWaehrung })) await this.einstellungenSpeichern(gemerkt);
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

  /**
   * @param {string} reiseId
   * @returns {Reise}
   */
  reise(reiseId) {
    const reise = this.alleReisen.get(reiseId);
    if (!reise || reise.deleted) throw new KassenFehler('Die Reise gibt es nicht mehr.');
    return reise;
  }

  /**
   * Die Reise, wenn sie sich ändern lässt. Eine abgeschlossene Reise lässt sich ansehen und teilen, aber nicht ändern (6a).
   * @private
   * @param {string} reiseId
   * @returns {Reise}
   */
  offeneReise(reiseId) {
    const reise = this.reise(reiseId);
    if (reise.abgeschlossen) throw new KassenFehler(`„${reise.name}“ ist abgeschlossen. Zum Ändern zuerst wieder öffnen.`);
    return reise;
  }

  /**
   * Schließt die Reise ab; ist sie es schon, bleibt der erste Zeitpunkt. Offene Salden fragt die Oberfläche vorher nach.
   * @param {string} reiseId
   */
  async reiseAbschliessen(reiseId) {
    const reise = this.reise(reiseId);
    if (reise.abgeschlossen) return;
    await this.reiseSpeichern(geaendert(reise, { abgeschlossen: this.umgebung.jetzt().toISOString() }, this.umgebung, this.geraetId));
  }

  /**
   * Hebt den Abschluss auf, als neue Fassung der Reise, damit der Abgleich sie weitergibt.
   * @param {string} reiseId
   */
  async reiseWiederOeffnen(reiseId) {
    const reise = this.reise(reiseId);
    if (!reise.abgeschlossen) return;
    const offen = { ...reise };
    delete offen.abgeschlossen;
    await this.reiseSpeichern(geaendert(offen, {}, this.umgebung, this.geraetId));
  }

  /**
   * Löscht Reisen mit allem, was dazugehört, endgültig (R8). Von jeder bleibt nur eine leere Markierung für den Abgleich.
   * @param {readonly string[]} reiseIds
   */
  async reisenLoeschen(reiseIds) {
    const marken = reiseIds.map((id) => reiseGeleert(geloescht(this.reise(id), this.umgebung, this.geraetId)));
    await this.db.schreibeMehrere(marken.map((objekt) => ({ speicher: /** @type {const} */ ('reisen'), objekt })));
    for (const m of marken) this.alleReisen.set(m.id, m);
    await this.aufraeumen();
  }

  /**
   * Status für das Schild in der Reisenübersicht: abgeschlossen geht vor; ausgeglichen heißt, es gibt Ausgaben,
   * keiner fehlt der Betrag und alle Salden sind 0; sonst läuft die Reise.
   * @param {string} reiseId
   * @returns {ReiseStatus}
   */
  reiseStatus(reiseId) {
    const reise = this.reise(reiseId);
    if (reise.abgeschlossen) return 'abgeschlossen';
    if (!this.buchungenDerReise(reiseId).some((b) => b.art === 'ausgabe') || this.ausgabenOhneBetrag(reiseId) > 0) return 'laeuft';
    return [...this.abrechnung(reiseId).salden.values()].every((s) => s === 0) ? 'ausgeglichen' : 'laeuft';
  }

  /**
   * Zahl der Ausgaben mit Betrag 0. Sie sind Platzhalter, deren Betrag noch nachgetragen wird (10h).
   * @param {string} reiseId
   */
  ausgabenOhneBetrag(reiseId) {
    return this.buchungenDerReise(reiseId).filter(betragFehlt).length;
  }

  /**
   * Personen der Reise in ihrer festen Reihenfolge.
   * @param {Reise} reise
   * @returns {Person[]}
   */
  personenDerReise(reise) {
    return reise.personenIds.map((id) => this.personen.get(id)).filter((p) => p !== undefined);
  }

  /**
   * Personen aus anderen Reisen, die noch nicht in dieser Reise sind, nach Namen sortiert.
   * @param {Reise} reise
   * @returns {Person[]}
   */
  personenAusFrueherenReisen(reise) {
    const ids = new Set(this.reisen().flatMap((r) => r.personenIds));
    return [...ids]
      .filter((id) => !reise.personenIds.includes(id))
      .map((id) => this.personen.get(id))
      .filter(istVorhanden)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  /**
   * Die Person, die dieses Gerät in der Reise benutzt, falls festgelegt.
   * @param {string} reiseId
   * @returns {Person | undefined}
   */
  ichBin(reiseId) {
    const id = this.einstellungen.ichBin[reiseId];
    const reise = this.alleReisen.get(reiseId);
    return id && reise?.personenIds.includes(id) ? this.personen.get(id) : undefined;
  }

  /**
   * Legt eine Reise an. Personen werden neu angelegt (`name`) oder aus früheren Reisen übernommen (`id`). Steht bei einer
   * übernommenen auch der Name, entsteht sie neu, falls der Abgleich sie inzwischen entfernt hat.
   * @param {{ name: string, basiswaehrung: string, personen: ({ name: string } | { id: string, name?: string })[] }} eingabe
   * @returns {Promise<Reise>}
   */
  reiseAnlegen(eingabe) {
    return this.nacheinander(() => this.jetztReiseAnlegen(eingabe));
  }

  /**
   * @private
   * @param {Parameters<Kasse['reiseAnlegen']>[0]} eingabe
   * @returns {Promise<Reise>}
   */
  async jetztReiseAnlegen(eingabe) {
    const name = pruefeName(eingabe.name, 'Die Reise', 60);
    pruefeWaehrung(eingabe.basiswaehrung);
    if (eingabe.personen.length === 0) throw new KassenFehler('Die Reise braucht mindestens eine Person.');

    /** @type {Person[]} */
    const neuePersonen = [];
    /** @type {string[]} */
    const personenIds = [];
    /** @type {string[]} */
    const namen = [];
    for (const angabe of eingabe.personen) {
      const vorhanden = 'id' in angabe ? this.personen.get(angabe.id) : undefined;
      if (istVorhanden(vorhanden)) {
        personenIds.push(vorhanden.id);
        namen.push(vorhanden.name);
      } else {
        if (angabe.name === undefined) throw new KassenFehler('Eine ausgewählte Person gibt es nicht mehr.');
        const person = neuerEintrag({ name: pruefeName(angabe.name, 'Jede Person', 40) }, this.umgebung, this.geraetId);
        neuePersonen.push(person);
        personenIds.push(person.id);
        namen.push(person.name);
      }
    }
    pruefeEindeutig(namen);

    const reise = neuerEintrag({ name, basiswaehrung: eingabe.basiswaehrung, personenIds }, this.umgebung, this.geraetId);
    await this.reiseMitPersonenSpeichern(reise, neuePersonen);
    await this.einstellungenSpeichern({ aktiveReiseId: reise.id });
    return reise;
  }

  /** @param {string} reiseId */
  async reiseWaehlen(reiseId) {
    this.reise(reiseId);
    await this.einstellungenSpeichern({ aktiveReiseId: reiseId });
  }

  /**
   * Ändert Name oder Basiswährung. Die Basiswährung nur, solange die Reise keine Buchungen hat.
   * @param {string} reiseId
   * @param {{ name?: string, basiswaehrung?: string }} aenderung
   */
  async reiseAendern(reiseId, aenderung) {
    const reise = this.offeneReise(reiseId);
    /** @type {{ name?: string, basiswaehrung?: string, waehrungen?: ReiseWaehrung[] }} */
    const neu = {};
    if (aenderung.name !== undefined) neu.name = pruefeName(aenderung.name, 'Die Reise', 60);
    if (aenderung.basiswaehrung !== undefined && aenderung.basiswaehrung !== reise.basiswaehrung) {
      pruefeWaehrung(aenderung.basiswaehrung);
      if (this.buchungenDerReise(reiseId).length > 0) {
        throw new KassenFehler('Die Basiswährung lässt sich nur ändern, solange die Reise keine Ausgaben hat.');
      }
      neu.basiswaehrung = aenderung.basiswaehrung;
      if (reise.waehrungen) neu.waehrungen = reise.waehrungen.filter((w) => w.code !== aenderung.basiswaehrung);
    }
    await this.reiseSpeichern(geaendert(reise, neu, this.umgebung, this.geraetId));
  }

  /**
   * Das gemeinsame Konto der Reise (R14). Wurde in ihr noch keins festgelegt, ist es aus, und die Inhaber kommen aus der neuesten
   * anderen Reise, deren Inhaber alle auch hier dabei sind.
   * @param {string} reiseId
   * @returns {{ inhaber: string[], ein: boolean } | null} `null`, wenn keins bekannt ist, das zu den Personen passt.
   */
  konto(reiseId) {
    const reise = this.reise(reiseId);
    const passt = (/** @type {Reise} */ r) => (r.konto?.inhaber.length ?? 0) >= 2 && r.konto?.inhaber.every((id) => reise.personenIds.includes(id));
    const quelle = passt(reise) ? reise : this.reisen().find((r) => r.id !== reiseId && passt(r));
    if (!quelle?.konto) return null;
    const { inhaber, ein } = quelle.konto;
    return { inhaber: reise.personenIds.filter((id) => inhaber.includes(id)), ein: quelle === reise && ein };
  }

  /**
   * Legt fest, wem das gemeinsame Konto gehört und ob es in dieser Reise zur Wahl steht. Vorhandene Buchungen behalten ihre Inhaber.
   * @param {string} reiseId
   * @param {{ inhaber: readonly string[], ein: boolean }} konto
   */
  async kontoSetzen(reiseId, konto) {
    const reise = this.offeneReise(reiseId);
    const inhaber = reise.personenIds.filter((id) => konto.inhaber.includes(id));
    if (inhaber.length < 2 || inhaber.length !== konto.inhaber.length) {
      throw new KassenFehler('Das gemeinsame Konto braucht mindestens zwei Personen der Reise.');
    }
    const neu = geaendert(reise, {}, this.umgebung, this.geraetId);
    await this.reiseSpeichern({ ...neu, konto: { inhaber, ein: konto.ein, geaendert: neu.updatedAt } });
  }

  /**
   * Name für „Bezahlt von“ und „Von“.
   * @param {Buchung} b
   */
  zahlerName(b) {
    return zahlerVon(b).length > 1 ? KONTO_NAME : (this.personen.get(b.bezahltVon)?.name ?? '?');
  }

  /**
   * Namen für „Für wen“ und „An“; eine Zahlung an mehrere ging an das gemeinsame Konto.
   * @param {Buchung} b
   */
  empfaengerName(b) {
    if (b.art === 'zahlung' && b.fuerPersonen.length > 1) return KONTO_NAME;
    return b.fuerPersonen.map((id) => this.personen.get(id)?.name ?? '?').join(', ');
  }

  /**
   * Beschreibt eine Zahlung aus Sicht einer Person, z. B. „an Lena“ oder „vom gemeinsamen Konto“.
   * @param {Buchung} b
   * @param {number} betrag Wirkung auf den Saldo der Person: positiv geleistet, negativ erhalten.
   */
  zahlungText(b, betrag) {
    if (betrag > 0) return b.fuerPersonen.length > 1 ? 'an das gemeinsame Konto' : `an ${this.empfaengerName(b)}`;
    return zahlerVon(b).length > 1 ? 'vom gemeinsamen Konto' : `von ${this.zahlerName(b)}`;
  }

  /**
   * Weitere Währungen der Reise in ihrer Reihenfolge. Ältere Reisen ohne Liste und Währungen, die nur in Buchungen
   * vorkommen, erscheinen mit Tageskurs dahinter.
   * @param {string} reiseId
   * @returns {ReiseWaehrung[]}
   */
  reiseWaehrungen(reiseId) {
    const reise = this.reise(reiseId);
    const liste = reise.waehrungen ?? [];
    const benutzt = [...new Set(this.buchungenDerReise(reiseId).map((b) => b.waehrung))]
      .filter((c) => c !== reise.basiswaehrung && !liste.some((w) => w.code === c))
      .sort();
    return [...liste, ...benutzt.map((code) => ({ code, kurs: '' }))];
  }

  /**
   * Nimmt eine Währung in die Reise auf, zunächst mit Tageskurs. Ist sie schon dabei, ändert sich nichts.
   * @param {string} reiseId
   * @param {string} code
   */
  async waehrungHinzufuegen(reiseId, code) {
    const reise = this.offeneReise(reiseId);
    pruefeWaehrung(code);
    if (code === reise.basiswaehrung) throw new KassenFehler(`${code} ist schon die Basiswährung der Reise.`);
    const liste = this.reiseWaehrungen(reiseId);
    if (liste.some((w) => w.code === code) && reise.waehrungen?.some((w) => w.code === code)) return;
    await this.waehrungenSpeichern(ohneEntfernt(reise, code), [...liste.filter((w) => w.code !== code), { code, kurs: '' }]);
  }

  /**
   * Setzt einen festen Kurs für die ganze Reise; leer heißt wieder Tageskurs.
   * @param {string} reiseId
   * @param {string} code
   * @param {string} kurs Dezimalzahl mit Punkt, z. B. aus `kursLesen`, oder leer.
   */
  async waehrungKursSetzen(reiseId, code, kurs) {
    const reise = this.offeneReise(reiseId);
    if (code === reise.basiswaehrung) throw new KassenFehler('In der Basiswährung ist der Kurs immer 1.');
    if (kurs !== '' && (!/^\d+(\.\d+)?$/.test(kurs) || !/[1-9]/.test(kurs))) {
      throw new KassenFehler('Der Kurs muss eine Zahl größer als 0 sein.');
    }
    await this.waehrungHinzufuegen(reiseId, code);
    const liste = this.reiseWaehrungen(reiseId).map((w) => (w.code === code ? { code, kurs } : w));
    await this.waehrungenSpeichern(this.reise(reiseId), liste);
  }

  /**
   * Nimmt eine Währung aus der Reise. Geht nur, wenn keine Buchung der Reise sie nutzt.
   * @param {string} reiseId
   * @param {string} code
   */
  async waehrungEntfernen(reiseId, code) {
    const reise = this.offeneReise(reiseId);
    if (this.buchungenDerReise(reiseId).some((b) => b.waehrung === code)) {
      throw new KassenFehler('Die Währung kommt in Ausgaben vor und lässt sich deshalb nicht entfernen.');
    }
    await this.waehrungenSpeichern(mitEntfernt(reise, code), this.reiseWaehrungen(reiseId).filter((w) => w.code !== code));
  }

  /**
   * @private
   * @param {Reise} reise
   * @param {ReiseWaehrung[]} waehrungen
   */
  async waehrungenSpeichern(reise, waehrungen) {
    await this.reiseSpeichern(geaendert(reise, { waehrungen }, this.umgebung, this.geraetId));
  }

  /**
   * @param {string} reiseId
   * @param {string} name
   */
  async personHinzufuegen(reiseId, name) {
    const reise = this.offeneReise(reiseId);
    const person = neuerEintrag({ name: pruefeName(name, 'Jede Person', 40) }, this.umgebung, this.geraetId);
    pruefeEindeutig([...this.personenDerReise(reise).map((p) => p.name), person.name]);
    await this.reiseMitPersonenSpeichern(geaendert(reise, { personenIds: [...reise.personenIds, person.id] }, this.umgebung, this.geraetId), [person]);
    return person;
  }

  /**
   * @param {string} reiseId
   * @param {string} personId
   */
  personUebernehmen(reiseId, personId) {
    return this.nacheinander(() => this.jetztPersonUebernehmen(reiseId, personId));
  }

  /**
   * @private
   * @param {string} reiseId
   * @param {string} personId
   */
  async jetztPersonUebernehmen(reiseId, personId) {
    const reise = this.offeneReise(reiseId);
    const person = this.personen.get(personId);
    if (!person || person.deleted) throw new KassenFehler('Die Person gibt es nicht mehr.');
    if (reise.personenIds.includes(personId)) return;
    pruefeEindeutig([...this.personenDerReise(reise).map((p) => p.name), person.name]);
    await this.reiseSpeichern(geaendert(ohneEntfernt(reise, personId), { personenIds: [...reise.personenIds, personId] }, this.umgebung, this.geraetId));
  }

  /**
   * Benennt eine Person um; das gilt in allen Reisen, in denen sie dabei ist.
   * @param {string} personId
   * @param {string} name
   */
  async personUmbenennen(personId, name) {
    const person = this.personen.get(personId);
    if (!person || person.deleted) throw new KassenFehler('Die Person gibt es nicht mehr.');
    const neuerName = pruefeName(name, 'Jede Person', 40);
    for (const reise of this.reisen().filter((r) => r.personenIds.includes(personId))) {
      pruefeEindeutig(this.personenDerReise(reise).map((p) => (p.id === personId ? neuerName : p.name)));
    }
    await this.personSpeichern(geaendert(person, { name: neuerName }, this.umgebung, this.geraetId));
  }

  /**
   * Nimmt eine Person aus der Reise. Geht nur, wenn sie in keiner Buchung der Reise vorkommt.
   * @param {string} reiseId
   * @param {string} personId
   */
  async personEntfernen(reiseId, personId) {
    const reise = this.offeneReise(reiseId);
    if (reise.personenIds.length <= 1) throw new KassenFehler('Die letzte Person einer Reise lässt sich nicht entfernen.');
    const benutzt = this.buchungenDerReise(reiseId).some((b) => beteiligte(b).includes(personId));
    if (benutzt) throw new KassenFehler('Die Person kommt in Ausgaben vor und lässt sich deshalb nicht entfernen.');
    await this.reiseSpeichern(
      geaendert(mitEntfernt(reise, personId), { personenIds: reise.personenIds.filter((id) => id !== personId) }, this.umgebung, this.geraetId),
    );
    /** @type {Partial<Einstellungen>} */
    const aenderung = {};
    if (this.einstellungen.ichBin[reiseId] === personId) aenderung.ichBin = ohneSchluessel(this.einstellungen.ichBin, reiseId);
    if (this.einstellungen.zuletztZahler[reiseId] === personId) {
      aenderung.zuletztZahler = ohneSchluessel(this.einstellungen.zuletztZahler, reiseId);
    }
    if (Object.keys(aenderung).length > 0) await this.einstellungenSpeichern(aenderung);
  }

  /**
   * @param {string} reiseId
   * @param {string | null} personId `null` hebt die Festlegung auf.
   */
  async ichBinSetzen(reiseId, personId) {
    const reise = this.reise(reiseId);
    if (personId !== null && !reise.personenIds.includes(personId)) throw new KassenFehler('Die Person gehört nicht zur Reise.');
    const ichBin = personId === null ? ohneSchluessel(this.einstellungen.ichBin, reiseId) : { ...this.einstellungen.ichBin, [reiseId]: personId };
    await this.einstellungenSpeichern({ ichBin });
  }

  /**
   * Nicht gelöschte Buchungen der Reise, neuester Tag zuerst, am selben Tag die späteste Uhrzeit zuerst;
   * ohne Uhrzeit darunter. Bei gleicher Uhrzeit die zuletzt erfasste zuerst.
   * @param {string} reiseId
   * @returns {Buchung[]}
   */
  buchungenDerReise(reiseId) {
    return [...this.alleBuchungen.values()]
      .filter((b) => b.reiseId === reiseId && !b.deleted)
      .sort((a, b) => vergleiche(b.datum, a.datum) || vergleiche(b.zeit ?? '', a.zeit ?? '') || vergleiche(b.createdAt, a.createdAt));
  }

  /**
   * @param {string} id
   * @returns {Buchung}
   */
  buchung(id) {
    const buchung = this.alleBuchungen.get(id);
    if (!buchung || buchung.deleted) throw new KassenFehler('Die Ausgabe gibt es nicht mehr.');
    return buchung;
  }

  /**
   * Speichert eine neue Buchung oder, mit `id`, eine neue Fassung einer vorhandenen.
   * In Stufe 2 ist jede Buchung in der Basiswährung der Reise (Kurs 1).
   * @param {Entwurf} entwurf
   * @param {string} [id]
   * @returns {Promise<Buchung>}
   */
  async buchungSpeichern(entwurf, id) {
    const reise = this.offeneReise(entwurf.reiseId);
    if (entwurf.basiswaehrung !== undefined && entwurf.basiswaehrung !== reise.basiswaehrung) {
      throw new KassenFehler(`Die Reise hat inzwischen die Basiswährung ${reise.basiswaehrung}. Bitte die Ausgabe abbrechen und neu eingeben.`);
    }
    const vorher = id ? this.buchung(id) : undefined;
    if (vorher) this.offeneReise(vorher.reiseId);
    const felder = { ...pruefeEntwurf(this.mitKonto(entwurf, vorher), reise), ...this.kategorieFelder(entwurf, vorher) };
    const buchung = vorher
      ? geaendert(vorher, felder, this.umgebung, this.geraetId)
      : neuerEintrag(felder, this.umgebung, this.geraetId);
    await this.buchungAblegen(buchung);
    if (buchung.waehrung !== reise.basiswaehrung && !reise.waehrungen?.some((w) => w.code === buchung.waehrung)) {
      await this.waehrungHinzufuegen(reise.id, buchung.waehrung);
    }
    if (buchung.art === 'ausgabe') {
      await this.einstellungenSpeichern({
        zuletztZahler: { ...this.einstellungen.zuletztZahler, [reise.id]: entwurf.vonKonto ? ZAHLER_KONTO : buchung.bezahltVon },
        zuletztWaehrung: { ...this.einstellungen.zuletztWaehrung, [reise.id]: buchung.waehrung },
      });
    }
    return buchung;
  }

  /**
   * Ergänzt einen Entwurf um die Inhaber, wenn das gemeinsame Konto beteiligt ist. Beim Bearbeiten bleiben es die Inhaber, die beim
   * Erfassen galten, auch wenn das Konto inzwischen anders eingestellt oder aus ist.
   * @private
   * @param {Entwurf} entwurf
   * @param {Buchung | undefined} vorher
   * @returns {Entwurf & { konto?: string[] }}
   */
  mitKonto(entwurf, vorher) {
    const eingestellt = this.konto(entwurf.reiseId);
    const jetzt = eingestellt?.ein ? eingestellt.inhaber : [];
    const gewechselt = entwurf.kontoInhaber !== undefined && !gleichePersonen(entwurf.kontoInhaber, jetzt);
    const wechsel = () => new KassenFehler('Das gemeinsame Konto wurde inzwischen geändert. Bitte die Seite verlassen und noch einmal eingeben.');
    if (entwurf.art === 'zahlung' && entwurf.fuerPersonen.length > 1) {
      const anKonto = [jetzt, vorher?.fuerPersonen ?? []].some((inhaber) => gleichePersonen(entwurf.fuerPersonen, inhaber));
      if (!anKonto && gewechselt) throw wechsel();
      if (!anKonto) throw new KassenFehler('Eine Zahlung geht an genau eine Person.');
      if (entwurf.vonKonto) throw new KassenFehler('Eine Zahlung an sich selbst ergibt keinen Sinn.');
    }
    if (!entwurf.vonKonto) return vorher?.konto ? { ...entwurf, konto: undefined } : entwurf;
    const bisher = vorher ? zahlerVon(vorher) : [];
    if (bisher.length <= 1 && gewechselt) throw wechsel();
    const [erster, ...weitere] = bisher.length > 1 ? bisher : jetzt;
    if (erster === undefined) throw new KassenFehler('In dieser Reise ist kein gemeinsames Konto eingeschaltet.');
    return { ...entwurf, bezahltVon: erster, konto: [erster, ...weitere] };
  }

  /**
   * Kategorie für eine Beschreibung (5b). Hat der Nutzer dieselbe Beschreibung schon einmal selbst einer Kategorie
   * zugeordnet, gilt die zuletzt so geänderte, auch aus anderen Reisen; sonst entscheiden die Wörter.
   * @param {string} beschreibung
   * @returns {string} Kennung der Kategorie
   */
  kategorieVorschlagen(beschreibung) {
    return this.gelernteKategorie(beschreibung) ?? kategorieAusWoertern(beschreibung);
  }

  /**
   * Kategorie, die der Nutzer für dieselbe Beschreibung zuletzt selbst gewählt hat.
   * @private
   * @param {string} beschreibung
   * @returns {string | undefined}
   */
  gelernteKategorie(beschreibung) {
    const gesucht = beschreibungVergleichbar(beschreibung);
    if (gesucht === '') return undefined;
    /** @type {Buchung | undefined} */
    let frueher;
    for (const b of this.alleBuchungen.values()) {
      if (b.deleted || b.art !== 'ausgabe' || !b.kategorieVonHand || !b.kategorie || !istKategorie(b.kategorie)) continue;
      if (beschreibungVergleichbar(b.beschreibung) !== gesucht) continue;
      if (!frueher || b.updatedAt > frueher.updatedAt) frueher = b;
    }
    return frueher?.kategorie;
  }

  /**
   * Ausgaben der Reise, deren Kategorie fehlt oder automatisch gewählt wurde, gleiche Beschreibungen zusammen (7c).
   * Nicht erkannte zuerst, dann nach Summe. Ohne Beschreibung steht jede Ausgabe für sich.
   * @param {string} reiseId
   * @returns {OffeneKategorie[]}
   */
  kategorienOffen(reiseId) {
    /** @type {Map<string, Buchung[]>} */
    const gruppen = new Map();
    for (const b of this.buchungenDerReise(reiseId)) {
      if (b.art !== 'ausgabe' || (b.kategorieVonHand && b.kategorie)) continue;
      const schluessel = beschreibungVergleichbar(b.beschreibung) || `ohne-${b.id}`;
      gruppen.set(schluessel, [...(gruppen.get(schluessel) ?? []), b]);
    }
    return [...gruppen.values()]
      .flatMap((liste) => {
        const [neueste] = liste;
        if (!neueste) return [];
        const vorschlag = this.kategorieVorschlagen(neueste.beschreibung);
        return {
          beschreibung: neueste.beschreibung,
          datum: neueste.datum,
          ids: liste.map((b) => b.id),
          summe: liste.reduce((summe, b) => summe + b.betragBasis, 0),
          kategorie: vorschlag,
          erkannt: vorschlag !== SONSTIGES || this.gelernteKategorie(neueste.beschreibung) !== undefined,
        };
      })
      .sort((a, b) => Number(a.erkannt) - Number(b.erkannt) || b.summe - a.summe || a.beschreibung.localeCompare(b.beschreibung, 'de'));
  }

  /**
   * Legt Kategorien fest, wie vom Nutzer gewählt, alle in einem Schritt (7c). Geht auch in einer abgeschlossenen Reise,
   * weil sich an Beträgen und Salden nichts ändert.
   * @param {string} reiseId
   * @param {{ ids: readonly string[], kategorie: string }[]} festlegungen
   */
  async kategorienFestlegen(reiseId, festlegungen) {
    this.reise(reiseId);
    const buchungen = festlegungen.flatMap(({ ids, kategorie: neu }) => {
      if (!istKategorie(neu)) throw new KassenFehler('Die Kategorie ist unbekannt.');
      return ids.map((id) => {
        const b = this.buchung(id);
        if (b.reiseId !== reiseId || b.art !== 'ausgabe') throw new KassenFehler('Die Ausgabe gehört nicht zur Reise.');
        return geaendert(b, { kategorie: neu, kategorieVonHand: true }, this.umgebung, this.geraetId);
      });
    });
    await this.db.schreibeMehrere(buchungen.map((objekt) => ({ speicher: /** @type {const} */ ('buchungen'), objekt })));
    for (const b of buchungen) this.alleBuchungen.set(b.id, b);
  }

  /** @param {string} id */
  async buchungLoeschen(id) {
    const buchung = this.buchung(id);
    this.offeneReise(buchung.reiseId);
    await this.buchungAblegen(buchungGeleert(geloescht(buchung, this.umgebung, this.geraetId)));
    this.zuletztGeloescht = buchung;
  }

  /**
   * Holt die zuletzt gelöschte Buchung unverändert zurück (Rückgängig, 6b), solange die App offen ist.
   * Ist sie nicht gelöscht, ändert sich nichts.
   * @param {string} id
   * @returns {Promise<Buchung>}
   */
  async buchungWiederherstellen(id) {
    const marke = this.alleBuchungen.get(id);
    if (marke && !marke.deleted) return marke;
    const buchung = this.zuletztGeloescht;
    if (!marke || buchung?.id !== id) throw new KassenFehler('Die Ausgabe gibt es nicht mehr.');
    const reise = this.offeneReise(buchung.reiseId);
    const fehlt = beteiligte(buchung).find((p) => !reise.personenIds.includes(p));
    if (fehlt !== undefined) {
      const name = this.personen.get(fehlt)?.name ?? 'Eine Person';
      throw new KassenFehler(`${name} gehört nicht mehr zur Reise. Die Ausgabe lässt sich deshalb nicht zurückholen.`);
    }
    // Neuer als die Markierung, sonst nähme der Abgleich die Buchung wieder weg.
    const zurueck = wiederhergestellt({ ...buchung, updatedAt: marke.updatedAt }, this.umgebung, this.geraetId);
    await this.buchungAblegen(zurueck);
    return zurueck;
  }

  /**
   * Buchungen der Reise, die zu allen Wörtern des Suchbegriffs passen, in der Reihenfolge der Liste (6c).
   * Gesucht wird in Beschreibung, Betrag, Währung, Personen und Kategorie; Groß- und Kleinschreibung und Umlaute
   * zählen nicht, wie bei den Kategorien. Ein Betrag mit Komma oder Punkt zählt als Ganzes. Besteht der Begriff nur aus
   * Zeichen, die sonst nicht zählen („!!“, Emoji), wird er wörtlich gesucht. Ein leerer Begriff liefert alle.
   * @param {string} reiseId
   * @param {string} begriff
   * @returns {Buchung[]}
   */
  buchungenSuchen(reiseId, begriff) {
    const reise = this.reise(reiseId);
    const alle = this.buchungenDerReise(reiseId);
    const woertlich = begriff.trim().toLocaleLowerCase('de');
    if (woertlich === '') return alle;
    // „12,50€“ ist Betrag und Zeichen, deshalb trennt ein Währungszeichen.
    const teile = woertlich.replace(/\p{Sc}/gu, ' ').split(/\s+/).filter((t) => t !== '');
    const betraege = teile.filter((t) => BETRAG_GESUCHT.test(t));
    const woerter = teile.filter((t) => !BETRAG_GESUCHT.test(t)).flatMap((t) => beschreibungVergleichbar(t).split(' ')).filter((w) => w !== '');
    return alle.filter((b) => {
      const text = this.suchtext(b, reise);
      if (betraege.length + woerter.length === 0) return text.toLocaleLowerCase('de').includes(woertlich);
      const vergleichbar = beschreibungVergleichbar(text);
      return woerter.every((w) => vergleichbar.includes(w)) && betraege.every((t) => this.betragPasst(b, reise, t));
    });
  }

  /**
   * Ob ein gesuchter Betrag („12,50“, „12.50“, „1.250,5“) vorne in einem Betrag der Buchung steht oder wörtlich in der Beschreibung.
   * @private
   * @param {Buchung} b
   * @param {Reise} reise
   * @param {string} gesucht
   */
  betragPasst(b, reise, gesucht) {
    const formen = [gesucht, gesucht.includes(',') ? gesucht : gesucht.replace(/\.(?=\d*$)/, ',')];
    return b.beschreibung.includes(gesucht) || this.suchBetraege(b, reise).some((betrag) => formen.some((f) => betrag.startsWith(f)));
  }

  /**
   * Beträge der Buchung in ihrer Währung und in der Basiswährung, mit und ohne Tausenderpunkte.
   * @private
   * @param {Buchung} b
   * @param {Reise} reise
   */
  suchBetraege(b, reise) {
    const texte = [betragAnzeigen(b.betrag, b.waehrung)];
    if (b.waehrung !== reise.basiswaehrung) texte.push(betragAnzeigen(b.betragBasis, reise.basiswaehrung));
    return texte.flatMap((text) => [text, text.replace(/\./g, '')]);
  }

  /**
   * Alles, was an einer Buchung gefunden werden soll, als ein Text.
   * @private
   * @param {Buchung} b
   * @param {Reise} reise
   */
  suchtext(b, reise) {
    return [
      b.beschreibung,
      b.art === 'zahlung' ? 'Zahlung' : kategorie(b.kategorie).name,
      b.waehrung,
      ...this.suchBetraege(b, reise),
      this.zahlerName(b),
      this.empfaengerName(b),
      ...beteiligte(b).map((id) => this.personen.get(id)?.name ?? ''),
    ].join(' ');
  }

  /**
   * Vorbelegung für eine neue Ausgabe (R9): heute und jetzt, alle Personen und als Zahler zuerst der zuletzt Zahlende,
   * sonst „ich bin“, sonst die erste Person.
   * @param {string} reiseId
   * @param {Date} jetzt
   */
  vorbelegung(reiseId, jetzt) {
    const reise = this.reise(reiseId);
    const zuletzt = this.einstellungen.zuletztZahler[reiseId];
    const bezahltVon =
      (zuletzt && reise.personenIds.includes(zuletzt) ? zuletzt : undefined) ?? this.ichBin(reiseId)?.id ?? reise.personenIds[0] ?? '';
    const vonKonto = zuletzt === ZAHLER_KONTO && this.konto(reiseId)?.ein === true;
    const waehrung = this.einstellungen.zuletztWaehrung[reiseId] ?? reise.basiswaehrung;
    return { bezahltVon, vonKonto, fuerPersonen: [...reise.personenIds], datum: heute(jetzt), zeit: uhrzeit(jetzt), waehrung };
  }

  /**
   * Stand der Abrechnung: Summe der Ausgaben, Saldo je Person und Überweisungsvorschläge.
   * @param {string} reiseId
   */
  abrechnung(reiseId) {
    const reise = this.reise(reiseId);
    const buchungen = this.buchungenDerReise(reiseId);
    const salden = saldenBerechnen(reise, buchungen);
    return { summe: ausgabenSumme(reise, buchungen), salden, ueberweisungen: ausgleichBerechnen(salden, reise.personenIds) };
  }

  /**
   * Ausgleich über das gemeinsame Konto und was danach unter den Inhabern offen bleibt; `null`, wenn es nicht eingeschaltet ist.
   * @param {string} reiseId
   */
  kontoAusgleich(reiseId) {
    const konto = this.konto(reiseId);
    return konto?.ein ? { inhaber: konto.inhaber, ...ausgleichMitKonto(this.reise(reiseId), this.buchungenDerReise(reiseId), konto.inhaber) } : null;
  }

  /**
   * Anteile, die eine Ausgabe beim Speichern bekäme, für die Vorschau beim Erfassen. Restcents hängen auch
   * von den bisherigen Ausgaben ab (R4).
   * @param {string} reiseId
   * @param {number} betragBasis
   * @param {readonly string[]} fuerPersonen
   * @param {string} [id] Beim Bearbeiten die Ausgabe selbst; sie behält ihren Platz in der Reihenfolge.
   * @returns {Map<string, number>}
   */
  anteileVorschau(reiseId, betragBasis, fuerPersonen, id) {
    const reise = this.reise(reiseId);
    const vorher = id ? this.buchung(id) : undefined;
    const entwurf = {
      id: vorher?.id ?? 'vorschau',
      createdAt: vorher?.createdAt ?? this.umgebung.jetzt().toISOString(),
      reiseId,
      art: /** @type {const} */ ('ausgabe'),
      betragBasis,
      bezahltVon: '',
      fuerPersonen,
      deleted: false,
    };
    const andere = this.buchungenDerReise(reiseId).filter((b) => b.id !== id);
    return anteileAllerBuchungen(reise, [...andere, entwurf]).get(entwurf.id) ?? new Map();
  }

  /**
   * Einzelposten zum Saldo einer Person, älteste Buchung zuerst, zum Nachrechnen.
   * @param {string} reiseId
   * @param {string} personId
   */
  saldoNachvollziehen(reiseId, personId) {
    const reise = this.reise(reiseId);
    try {
      return saldoZerlegen(reise, [...this.buchungenDerReise(reiseId)].reverse(), personId);
    } catch (fehler) {
      if (fehler instanceof RechenFehler) throw new KassenFehler(fehler.message);
      throw fehler;
    }
  }

  /**
   * Auswertung der Reise nach Kategorien, Personen und Tagen (5c).
   * @param {string} reiseId
   */
  auswertung(reiseId) {
    const reise = this.reise(reiseId);
    try {
      return auswertungBerechnen(reise, this.buchungenDerReise(reiseId));
    } catch (fehler) {
      if (fehler instanceof RechenFehler) throw new KassenFehler(fehler.message);
      throw fehler;
    }
  }

  /**
   * Kurzinfo für die Reisenübersicht. Der Zeitraum reicht von der ersten bis zur letzten Ausgabe (ohne Zahlungen);
   * der eigene Saldo ist `null`, solange auf diesem Gerät „ich bin“ nicht gesetzt ist.
   * @param {string} reiseId
   * @returns {{ von: string | null, bis: string | null, personen: number, summe: number, eigenerSaldo: number | null, status: ReiseStatus }}
   */
  reiseKurzinfo(reiseId) {
    const reise = this.reise(reiseId);
    const tage = this.buchungenDerReise(reiseId)
      .filter((b) => b.art === 'ausgabe')
      .map((b) => b.datum)
      .sort();
    const { summe, salden } = this.abrechnung(reiseId);
    const ich = this.ichBin(reiseId);
    return {
      von: tage[0] ?? null,
      bis: tage.at(-1) ?? null,
      personen: reise.personenIds.length,
      summe,
      eigenerSaldo: ich ? (salden.get(ich.id) ?? 0) : null,
      status: this.reiseStatus(reiseId),
    };
  }

  /**
   * Hält eine vorgeschlagene Überweisung als Zahlung von jetzt fest (R7). `null` steht für das gemeinsame Konto.
   * @param {string} reiseId
   * @param {import('./berechnung.js').KontoUeberweisung} ueberweisung
   * @param {Date} jetzt
   * @param {readonly string[]} [inhaber] Inhaber des Kontos, für die der Vorschlag berechnet wurde.
   */
  ausgleichErfassen(reiseId, ueberweisung, jetzt, inhaber = this.konto(reiseId)?.inhaber ?? []) {
    return this.buchungSpeichern({
      reiseId,
      art: 'zahlung',
      datum: heute(jetzt),
      zeit: uhrzeit(jetzt),
      beschreibung: '',
      betrag: ueberweisung.betrag,
      bezahltVon: ueberweisung.von ?? '',
      vonKonto: ueberweisung.von === null,
      kontoInhaber: inhaber,
      fuerPersonen: ueberweisung.an === null ? [...inhaber] : [ueberweisung.an],
    });
  }

  /**
   * Sicherung aller Reisen, Personen und Buchungen, auch gelöschter, ohne die Einstellungen dieses Geräts (4f).
   * @returns {{ dateiname: string, text: string }}
   */
  sicherungErstellen() {
    const jetzt = this.umgebung.jetzt();
    const daten = { personen: [...this.personen.values()], reisen: [...this.alleReisen.values()], buchungen: [...this.alleBuchungen.values()] };
    return { dateiname: sicherungDateiname(jetzt), text: JSON.stringify(sicherungBauen(daten, jetzt)) };
  }

  /**
   * Liest eine Sicherung und sagt, was das Übernehmen ändern würde. Speichert nichts.
   * @param {string} text
   * @returns {{ sicherung: Sicherung, uebersicht: SicherungsUebersicht }}
   */
  sicherungPruefen(text) {
    const sicherung = this.gelesen(text);
    const reisen = sicherung.reisen
      .filter((r) => !r.deleted)
      .sort((a, b) => vergleiche(b.createdAt, a.createdAt))
      .map((r) => ({
        name: r.name,
        buchungen: sicherung.buchungen.filter((b) => b.reiseId === r.id && !b.deleted).length,
        geloescht: this.alleReisen.get(r.id)?.deleted === true,
      }));
    return { sicherung, uebersicht: { erstellt: sicherung.erstellt, reisen, ...this.sicherungVergleichen(sicherung).zaehlung } };
  }

  /**
   * @private
   * @param {string} text
   * @param {string} [wort]
   * @returns {Sicherung}
   */
  gelesen(text, wort) {
    try {
      return sicherungLesen(text, wort);
    } catch (fehler) {
      if (fehler instanceof SicherungsFehler) throw new KassenFehler(fehler.message);
      throw fehler;
    }
  }

  /**
   * Der ganze Stand dieses Geräts für den Abgleich (8b), im Format der Sicherung.
   * @returns {{ text: string, inhalt: string }} `inhalt` ist für denselben Stand immer gleich, zum Vergleichen.
   */
  standErstellen() {
    const nachId = (/** @type {{ id: string }} */ a, /** @type {{ id: string }} */ b) => vergleiche(a.id, b.id);
    const daten = {
      personen: [...this.personen.values()].sort(nachId),
      reisen: [...this.alleReisen.values()].sort(nachId),
      buchungen: [...this.alleBuchungen.values()].sort(nachId),
    };
    return { text: JSON.stringify(sicherungBauen(daten, this.umgebung.jetzt())), inhalt: JSON.stringify(daten) };
  }

  /**
   * Übernimmt den Stand eines anderen Geräts beim Abgleich, nach denselben Regeln wie eine Sicherung. Anders als dort hält
   * eine Reise, die sich nicht übernehmen lässt, die anderen nicht auf, und haben zwei Geräte dieselbe Reise geändert,
   * gehen Personen, Währungen und das gemeinsame Konto der älteren Fassung nicht verloren.
   * @param {string} text
   * @returns {Promise<SicherungsZaehlung & { hinweise: string[] }>} `hinweise` nennt Reisen, die außen vor blieben.
   */
  async standUebernehmen(text) {
    const wort = 'Datei eines anderen Geräts';
    const vorher = this.aktiveReise();
    const gewaehlt = this.einstellungen.aktiveReiseId;
    let stand = this.gelesen(text, wort);
    /** @type {Map<string, string>} */
    const ausgelassen = new Map();
    for (;;) {
      try {
        const zaehlung = await this.sicherungUebernehmen(stand, wort, true);
        // Ohne eigene Wahl zeigt die App die neueste Reise; eine neue von einem anderen Gerät soll sie nicht verdrängen.
        const nochDa = vorher !== undefined && this.alleReisen.get(vorher.id)?.deleted === false;
        if (nochDa && this.einstellungen.aktiveReiseId === gewaehlt && this.aktiveReise()?.id !== vorher.id) {
          await this.einstellungenSpeichern({ aktiveReiseId: vorher.id });
        }
        return { ...zaehlung, hinweise: [...ausgelassen.values()] };
      } catch (fehler) {
        if (!(fehler instanceof ReiseFehler) || ausgelassen.has(fehler.reiseId)) throw fehler;
        const { reiseId, grund } = fehler;
        ausgelassen.set(reiseId, `${grund} Diese Reise wird nicht abgeglichen.`);
        stand = { ...stand, reisen: stand.reisen.filter((r) => r.id !== reiseId), buchungen: stand.buchungen.filter((b) => b.reiseId !== reiseId) };
      }
    }
  }

  /**
   * Übernimmt aus der Sicherung alles, was auf dem Gerät fehlt oder dort älter ist, in einem Schritt.
   * Einträge nur auf dem Gerät bleiben; eine neuere Löschung aus der Sicherung gilt wie beim Abgleich.
   * Danach verschwindet, was zu einer dabei gelöschten Reise gehört.
   * @param {Sicherung} sicherung
   * @param {string} [wort] Was es für den Nutzer ist, für die Meldungen.
   * @param {boolean} [ergaenzen] siehe `sicherungVergleichen`
   * @returns {Promise<SicherungsZaehlung>}
   */
  async sicherungUebernehmen(sicherung, wort, ergaenzen) {
    const { zaehlung, personen, reisen, buchungen } = this.sicherungVergleichen(sicherung, wort, ergaenzen);
    await this.db.schreibeNeuere([
      ...personen.map((objekt) => ({ speicher: /** @type {const} */ ('personen'), objekt })),
      ...reisen.map((objekt) => ({ speicher: /** @type {const} */ ('reisen'), objekt })),
      ...buchungen.map((objekt) => ({ speicher: /** @type {const} */ ('buchungen'), objekt })),
    ]);
    neuereMerken(this.personen, personen);
    neuereMerken(this.alleReisen, reisen);
    neuereMerken(this.alleBuchungen, buchungen);
    await this.aufraeumen();
    return zaehlung;
  }

  /**
   * Der andere Stand ohne alles, was zu gelöschten Reisen gehört, und ohne Personen, die dort niemand mehr braucht. Bei Reisen gewinnt
   * die Löschung immer, auch gegen eine spätere Änderung: Deren Ausgaben kämen sonst ohne den Rest zurück. Ist die andere Fassung neuer,
   * bekommt die Markierung eine neue Fassung, damit sie auch auf Geräten mit einer älteren Version der App gewinnt.
   * @private
   * @param {Sicherung} sicherung
   * @returns {Sicherung}
   */
  ohneGeloeschtes(sicherung) {
    const reisen = sicherung.reisen.map((dort) => {
      const hier = this.alleReisen.get(dort.id);
      if (!hier || hier.deleted === dort.deleted) return dort.deleted ? reiseGeleert(dort) : dort;
      const [marke, lebend] = dort.deleted ? [dort, hier] : [hier, dort];
      return reiseGeleert(neuerAls(lebend, marke) ? geloescht(lebend, this.umgebung, this.geraetId) : marke);
    });
    const weg = new Set([...this.alleReisen.values(), ...reisen].filter((r) => r.deleted).map((r) => r.id));
    const buchungen = sicherung.buchungen.filter((b) => !weg.has(b.reiseId)).map((b) => (b.deleted ? buchungGeleert(b) : b));
    const gebraucht = gebrauchtePersonen(reisen, buchungen);
    return { ...sicherung, personen: sicherung.personen.filter((p) => gebraucht.has(p.id)), reisen, buchungen };
  }

  /**
   * Vergleicht eine Sicherung mit dem Gerät: was neu ist, was neuer ist und was schon (gleich oder neuer) da ist.
   * @private
   * @param {Sicherung} gelesen
   * @param {string} [wort]
   * @param {boolean} [ergaenzen] Personen und Währungen aus der älteren Fassung einer Reise in die neuere aufnehmen. Nur beim
   *   Abgleich: Eine alte Sicherung brächte sonst zurück, was entfernt wurde, bevor die App sich das gemerkt hat.
   */
  sicherungVergleichen(gelesen, wort = 'Sicherung', ergaenzen = false) {
    const sicherung = this.ohneGeloeschtes(gelesen);
    /** @type {SicherungsZaehlung} */
    const zaehlung = { neu: 0, aktualisiert: 0, vorhanden: 0 };
    /**
     * @template {import('./eintraege.js').Kopf} T
     * @param {T[]} eintraege
     * @param {Map<string, T>} hier
     * @returns {T[]}
     */
    const zuUebernehmen = (eintraege, hier) => {
      /** @type {Map<string, T>} Kommt eine ID mehrfach vor, zählt ihre neueste Fassung. */
      const neueste = new Map();
      for (const e of eintraege) {
        const bisher = neueste.get(e.id);
        if (!bisher || neuerAls(e, bisher)) neueste.set(e.id, e);
      }
      return [...neueste.values()].filter((e) => {
        const vorhanden = hier.get(e.id);
        if (!vorhanden) zaehlung.neu++;
        else if (neuerAls(e, vorhanden)) zaehlung.aktualisiert++;
        else {
          zaehlung.vorhanden++;
          return false;
        }
        return true;
      });
    };
    const personen = zuUebernehmen(sicherung.personen, this.personen);
    const neuere = zuUebernehmen(sicherung.reisen, this.alleReisen);
    const buchungen = zuUebernehmen(sicherung.buchungen, this.alleBuchungen);
    /** @type {Map<string, Buchung[]>} Alle Buchungen je Reise, wie sie nach dem Übernehmen wären. */
    const nachReise = new Map();
    for (const b of new Map([...this.alleBuchungen, ...buchungen.map((n) => /** @type {const} */ ([n.id, n]))]).values()) {
      if (!b.deleted) nachReise.set(b.reiseId, [...(nachReise.get(b.reiseId) ?? []), b]);
    }
    const reisen = ergaenzen ? this.reisenErgaenzen(sicherung.reisen, neuere, nachReise, zaehlung) : neuere;
    const stimmig = this.sicherungStimmigMachen(sicherung, zaehlung, personen, reisen, nachReise, wort);
    // Wer danach in keiner Reise vorkommt, etwa weil er hier entfernt wurde, ist nicht neu: Das Aufräumen nähme ihn gleich wieder weg.
    const danach = new Map([...this.alleReisen, ...stimmig.map((r) => /** @type {const} */ ([r.id, r]))]);
    const gebraucht = gebrauchtePersonen([...danach.values()], [...nachReise.values()].flat());
    const noetig = personen.filter((p) => gebraucht.has(p.id));
    for (const p of personen) {
      if (gebraucht.has(p.id)) continue;
      if (this.personen.has(p.id)) zaehlung.aktualisiert--;
      else zaehlung.neu--;
    }
    return { zaehlung, personen: noetig, reisen: stimmig, buchungen };
  }

  /**
   * Haben beide Seiten eine Reise geändert, gewinnt die neuere Fassung; was nur die ältere an Personen und Währungen hat,
   * kommt als neue Fassung dazu.
   * @private
   * @param {Reise[]} dort Reisen des anderen Geräts.
   * @param {Reise[]} neuere Davon die, die zu übernehmen sind.
   * @param {ReadonlyMap<string, Buchung[]>} nachReise Buchungen je Reise nach dem Übernehmen.
   * @param {SicherungsZaehlung} zaehlung Wird angepasst, wenn eine Reise eine neue Fassung bekommt.
   * @returns {Reise[]}
   */
  reisenErgaenzen(dort, neuere, nachReise, zaehlung) {
    const ergebnis = new Map(neuere.map((r) => [r.id, r]));
    for (const r of dort) {
      const hier = this.alleReisen.get(r.id);
      if (!hier || hier.deleted || r.deleted) continue;
      const gewinnt = ergebnis.get(r.id);
      const buchungen = nachReise.get(r.id) ?? [];
      const ergaenzung = gewinnt ? ergaenzungAus(gewinnt, hier, buchungen) : ergaenzungAus(hier, r, buchungen);
      if (!ergaenzung) continue;
      ergebnis.set(r.id, geaendert(gewinnt ?? hier, ergaenzung, this.umgebung, this.geraetId));
      if (!gewinnt) {
        zaehlung.vorhanden--;
        zaehlung.aktualisiert++;
      }
    }
    return [...ergebnis.values()];
  }

  /**
   * Prüft den Stand, der nach dem Übernehmen entstünde, damit keine Reise danach unbrauchbar ist.
   * Jeder Eintrag wird für sich nach der neueren Fassung gewählt; dadurch kann eine Reise Personen verlieren,
   * die neue Ausgaben aus der Sicherung brauchen. Solche Personen kommen als neue Fassung der Reise dazu.
   * Abgelehnt wird, wenn sich Ausgaben nicht abrechnen lassen oder beide Seiten Ausgaben in verschiedenen Basiswährungen haben.
   * @private
   * @param {Sicherung} sicherung
   * @param {SicherungsZaehlung} zaehlung Wird angepasst, wenn eine Reise eine neue Fassung bekommt.
   * @param {Person[]} personen Zu übernehmende Personen.
   * @param {Reise[]} reisen Zu übernehmende Reisen.
   * @param {ReadonlyMap<string, Buchung[]>} nachReise Buchungen je Reise nach dem Übernehmen.
   * @param {string} wort
   * @returns {Reise[]} Die zu übernehmenden Reisen, ergänzt um nötige neue Fassungen.
   */
  sicherungStimmigMachen(sicherung, zaehlung, personen, reisen, nachReise, wort) {
    const bekanntePersonen = new Set([...this.personen.keys(), ...personen.map((p) => p.id)]);
    /** @type {Map<string, Reise>} */
    const zuSchreiben = new Map(reisen.map((r) => [r.id, r]));
    const reisenInSicherung = new Map(sicherung.reisen.map((r) => [r.id, r]));
    const buchungenInSicherung = new Set(sicherung.buchungen.map((b) => b.id));
    const beschaedigt = (/** @type {Reise} */ reise, /** @type {string} */ grund) =>
      new ReiseFehler(`Die ${wort} ist beschädigt: In der Reise „${reise.name}“ ${grund}.`, reise.id);

    for (const [reiseId, liste] of nachReise) {
      const hier = this.alleReisen.get(reiseId);
      let reise = zuSchreiben.get(reiseId) ?? hier;
      if (!reise || reise.deleted) continue;

      // Basiswährung: Ausgaben der Fassung, die verliert, sind in deren Basiswährung gerechnet.
      const dort = reisenInSicherung.get(reiseId);
      if (hier && dort && hier.basiswaehrung !== dort.basiswaehrung) {
        const sicherungGewinnt = neuerAls(dort, hier);
        const verliererHatAusgaben = liste.some((b) => (sicherungGewinnt ? this.alleBuchungen.has(b.id) : buchungenInSicherung.has(b.id)));
        if (verliererHatAusgaben) {
          throw new ReiseFehler(
            `Die Reise „${reise.name}“ hat in der ${wort} die Basiswährung ${dort.basiswaehrung}, auf diesem Gerät ${hier.basiswaehrung}, ` +
              'und es gibt schon Ausgaben in der anderen.',
            reiseId,
          );
        }
      }

      const fehlend = [...new Set(liste.flatMap(beteiligte))].filter((id) => !reise?.personenIds.includes(id));
      if (fehlend.some((id) => !bekanntePersonen.has(id))) throw beschaedigt(reise, 'nennt eine Ausgabe eine unbekannte Person');
      if (fehlend.length > 0) {
        const vorher = zuSchreiben.has(reiseId);
        reise = geaendert(reise, { personenIds: [...reise.personenIds, ...fehlend] }, this.umgebung, this.geraetId);
        zuSchreiben.set(reiseId, reise);
        if (!vorher && reisenInSicherung.has(reiseId)) {
          zaehlung.vorhanden--;
          zaehlung.aktualisiert++;
        }
      }

      if (liste.some((b) => !(b.betrag > 0 && b.betragBasis > 0) && !(betragFehlt(b) && b.betragBasis === 0))) throw beschaedigt(reise, 'hat eine Ausgabe keinen gültigen Betrag');
      try {
        saldenBerechnen(reise, liste);
      } catch (fehler) {
        if (fehler instanceof RechenFehler) throw beschaedigt(reise, `lässt sich eine Ausgabe nicht abrechnen (${fehler.message})`);
        throw fehler;
      }
    }
    return [...zuSchreiben.values()];
  }

  /**
   * Personen aller Reisen, dazu die neueste Reise mit ihnen, um Gleichnamige zu unterscheiden. Aus der neuesten Reise zuerst.
   * @returns {{ id: string, name: string, reise: string }[]}
   */
  bekanntePersonen() {
    /** @type {Map<string, { id: string, name: string, reise: string }>} */
    const bekannt = new Map();
    for (const reise of this.reisen()) {
      for (const p of this.personenDerReise(reise)) {
        if (!p.deleted && !bekannt.has(p.id)) bekannt.set(p.id, { id: p.id, name: p.name, reise: reise.name });
      }
    }
    return [...bekannt.values()];
  }

  /**
   * Rechnet aus, was der Import mit dieser Zuordnung übernehmen würde. Speichert nichts.
   * @param {Altdatei} datei
   * @param {Pick<ImportAngaben, 'waehrungen' | 'personen'>} zuordnung
   * @returns {ImportVorschau}
   */
  importVorschau(datei, zuordnung) {
    const { reise, namen, buchungen, uebersprungen } = this.importBauen(datei, zuordnung);
    const salden = saldenBerechnen(reise, buchungen);
    return {
      anzahl: buchungen.length,
      von: buchungen[0]?.datum ?? null,
      bis: buchungen.at(-1)?.datum ?? null,
      basiswaehrung: reise.basiswaehrung,
      summe: ausgabenSumme(reise, buchungen),
      salden: reise.personenIds.map((id, i) => ({ name: namen[i] ?? '', saldo: salden.get(id) ?? 0 })),
      uebersprungen,
      doppelt: this.gleicheReise(buchungen),
    };
  }

  /**
   * Übernimmt die Datei als neue Reise, in einem Schritt. Die gewählte Reise bleibt gewählt.
   * @param {Altdatei} datei
   * @param {ImportAngaben} angaben
   * @returns {Promise<{ reise: Reise, anzahl: number }>}
   */
  importUebernehmen(datei, angaben) {
    return this.nacheinander(() => this.jetztImportieren(datei, angaben));
  }

  /**
   * @private
   * @param {Altdatei} datei
   * @param {ImportAngaben} angaben
   * @returns {Promise<{ reise: Reise, anzahl: number }>}
   */
  async jetztImportieren(datei, angaben) {
    const name = pruefeName(angaben.name, 'Die Reise', 60);
    const gebaut = this.importBauen(datei, angaben);
    if (gebaut.buchungen.length === 0) throw new KassenFehler('Keine Ausgabe der Datei lässt sich übernehmen.');
    /** @type {Reise} */
    const reise = { ...gebaut.reise, name, ...(angaben.abschliessen ? { abgeschlossen: gebaut.reise.updatedAt } : {}) };
    const buchungen = gebaut.buchungen.map((b) => ({ ...b, kategorie: this.kategorieVorschlagen(b.beschreibung), kategorieVonHand: false }));
    await this.db.schreibeMehrere([
      ...gebaut.neuePersonen.map((objekt) => ({ speicher: /** @type {const} */ ('personen'), objekt })),
      { speicher: 'reisen', objekt: reise },
      ...buchungen.map((objekt) => ({ speicher: /** @type {const} */ ('buchungen'), objekt })),
    ]);
    for (const p of gebaut.neuePersonen) this.personen.set(p.id, p);
    this.alleReisen.set(reise.id, reise);
    for (const b of buchungen) this.alleBuchungen.set(b.id, b);
    return { reise, anzahl: buchungen.length };
  }

  /**
   * Baut Reise, neue Personen und Ausgaben, noch ohne Namen der Reise und Kategorien.
   * @private
   * @param {Altdatei} datei
   * @param {Pick<ImportAngaben, 'waehrungen' | 'personen'>} zuordnung
   */
  importBauen(datei, zuordnung) {
    /** @param {string} name */
    const codeVon = (name) => {
      const code = zuordnung.waehrungen.get(name);
      if (!code) throw new KassenFehler(`Bitte die Währung für „${name}“ wählen.`);
      pruefeWaehrung(code);
      return code;
    };
    const basiswaehrung = codeVon(datei.basis);
    /** @type {Map<string, string>} */
    const kurse = new Map();
    for (const { name, kurs } of datei.waehrungen) {
      const code = codeVon(name);
      if (code === basiswaehrung) {
        // In der Basiswährung ist der Kurs immer 1 (R3); mit einem anderen würden die Beträge still falsch.
        if (kurs !== '1') throw new KassenFehler(`„${name}“ hat einen eigenen Kurs und kann nicht auch ${code} sein. Bitte eine andere Währung wählen.`);
        continue;
      }
      const bisher = kurse.get(code);
      kurse.set(code, bisher === undefined || bisher === kurs ? kurs : '');
    }

    /** @type {Person[]} */
    const neuePersonen = [];
    /** @type {Map<string, Person>} Person je Name der Datei. */
    const personen = new Map();
    for (const name of datei.personen) {
      const id = zuordnung.personen.get(name);
      if (!id) {
        const kurz = name.length > 40 ? `${abgeschnitten(name, 39)}…` : name;
        const person = neuerEintrag({ name: kurz }, this.umgebung, this.geraetId);
        neuePersonen.push(person);
        personen.set(name, person);
        continue;
      }
      const vorhanden = this.personen.get(id);
      if (!istVorhanden(vorhanden)) throw new KassenFehler('Eine ausgewählte Person gibt es nicht mehr.');
      const anderer = [...personen].find(([, p]) => p.id === id);
      if (anderer) throw new KassenFehler(`„${anderer[0]}“ und „${name}“ sind derselben Person zugeordnet.`);
      personen.set(name, vorhanden);
    }
    const namen = [...personen.values()].map((p) => p.name);
    pruefeEindeutig(namen);

    // Nach Zeitpunkt sortiert und mit fortlaufender Erfassungszeit, damit Restcents (R4) in Vorschau und Reise gleich fallen.
    const sortiert = [...datei.buchungen].sort((a, b) => vergleiche(a.datum, b.datum) || vergleiche(a.zeit, b.zeit));
    const jetzt = this.umgebung.jetzt();
    /** @type {Reise} */
    const reise = {
      ...neuerEintrag(
        {
          name: '',
          basiswaehrung,
          personenIds: [...personen.values()].map((p) => p.id),
          waehrungen: [...kurse].map(([code, kurs]) => ({ code, kurs })),
        },
        this.umgebung,
        this.geraetId,
      ),
    };
    // Die Reisen stehen nach Anlagezeit; eine alte Reise soll nicht vor der laufenden stehen.
    const beginn = sortiert[0] ? `${sortiert[0].datum}T${sortiert[0].zeit}:00.000Z` : reise.createdAt;
    if (beginn < reise.createdAt) reise.createdAt = beginn;

    const idVon = (/** @type {string} */ name) => personen.get(name)?.id ?? '';
    /** @type {Buchung[]} */
    const buchungen = [];
    const uebersprungen = [...datei.uebersprungen];
    sortiert.forEach((b, i) => {
      const waehrung = codeVon(b.waehrung);
      try {
        const betrag = betragAusDezimal(b.betrag, waehrung);
        // Nur eine echte 0 ist ein Platzhalter; ein weggerundeter Betrag wäre still verloren.
        if (betrag === 0 && b.betrag !== '0') throw new KassenFehler(`Der Betrag ist weniger als ${betragAnzeigen(1, waehrung)}.`);
        const felder = pruefeEntwurf(
          {
            reiseId: reise.id,
            art: 'ausgabe',
            datum: b.datum,
            zeit: b.zeit,
            beschreibung: b.beschreibung,
            betrag,
            waehrung,
            kurs: b.kurs,
            bezahltVon: idVon(b.von),
            fuerPersonen: b.fuer.map(idVon),
          },
          reise,
        );
        const createdAt = new Date(jetzt.getTime() - (sortiert.length - i)).toISOString();
        buchungen.push({ ...neuerEintrag(felder, this.umgebung, this.geraetId), createdAt });
      } catch (fehler) {
        if (!(fehler instanceof KassenFehler || fehler instanceof GeldFehler)) throw fehler;
        uebersprungen.push({ beschreibung: b.beschreibung, grund: fehler.message.replace(/\.$/, '') });
      }
    });
    return { reise, neuePersonen, namen, buchungen, uebersprungen };
  }

  /**
   * Reise, in der die meisten dieser Ausgaben schon stehen, mit gleichem Zeitpunkt, Text und Betrag. Die alte App vergibt
   * keine Kennungen, deshalb lässt sich ein zweiter Import nur am Inhalt erkennen.
   * @private
   * @param {Buchung[]} buchungen
   * @returns {{ name: string, anzahl: number } | null}
   */
  gleicheReise(buchungen) {
    const schluessel = (/** @type {Buchung} */ b) => JSON.stringify([b.datum, b.zeit ?? '', b.beschreibung, b.betrag]);
    /** @type {{ name: string, anzahl: number } | null} */
    let beste = null;
    for (const reise of this.reisen()) {
      const hier = this.buchungenDerReise(reise.id).map(schluessel);
      let anzahl = 0;
      for (const b of buchungen) {
        const stelle = hier.indexOf(schluessel(b));
        if (stelle < 0) continue;
        hier.splice(stelle, 1);
        anzahl++;
      }
      if (anzahl > (beste?.anzahl ?? 0)) beste = { name: reise.name, anzahl };
    }
    return beste;
  }

  /**
   * Kategorie-Felder einer Ausgabe: selbst gewählt geht vor, eine früher selbst gewählte bleibt, sonst automatisch.
   * @private
   * @param {Entwurf} entwurf
   * @param {Buchung | undefined} vorher Die bisherige Fassung beim Bearbeiten.
   * @returns {Pick<Buchung, 'kategorie' | 'kategorieVonHand'>}
   */
  kategorieFelder(entwurf, vorher) {
    if (entwurf.art !== 'ausgabe') return {};
    if (entwurf.kategorie !== undefined) {
      if (!istKategorie(entwurf.kategorie)) throw new KassenFehler('Die Kategorie ist unbekannt.');
      return { kategorie: entwurf.kategorie, kategorieVonHand: true };
    }
    if (vorher?.kategorieVonHand && vorher.kategorie) return { kategorie: vorher.kategorie, kategorieVonHand: true };
    return { kategorie: this.kategorieVorschlagen(entwurf.beschreibung), kategorieVonHand: false };
  }

  /** Kennung dieses Geräts; benennt auch seine Datei beim Abgleich. */
  get geraetId() {
    return this.einstellungen.geraetId;
  }

  /**
   * @private
   * @param {Person} person
   */
  async personSpeichern(person) {
    await this.db.schreibe('personen', person);
    this.personen.set(person.id, person);
  }

  /**
   * Speichert eine Reise mit ihren neuen Personen in einem Schritt: Personen ohne Reise räumt die Kasse weg.
   * @private
   * @param {Reise} reise
   * @param {readonly Person[]} personen
   */
  async reiseMitPersonenSpeichern(reise, personen) {
    await this.db.schreibeMehrere([
      ...personen.map((objekt) => ({ speicher: /** @type {const} */ ('personen'), objekt })),
      { speicher: 'reisen', objekt: reise },
    ]);
    for (const p of personen) this.personen.set(p.id, p);
    this.alleReisen.set(reise.id, reise);
  }

  /**
   * @private
   * @param {Reise} reise
   */
  async reiseSpeichern(reise) {
    await this.db.schreibe('reisen', reise);
    this.alleReisen.set(reise.id, reise);
  }

  /**
   * @protected
   * @param {Buchung} buchung
   */
  async buchungAblegen(buchung) {
    await this.db.schreibe('buchungen', buchung);
    this.alleBuchungen.set(buchung.id, buchung);
  }

  /**
   * @protected
   * @param {Partial<Omit<Einstellungen, 'schluessel' | 'geraetId'>>} aenderung
   */
  async einstellungenSpeichern(aenderung) {
    const neu = { ...this.einstellungen, ...aenderung };
    await this.db.schreibe('einstellungen', neu);
    this.einstellungen = neu;
  }
}

/**
 * @param {Person | undefined} p
 * @returns {p is Person}
 */
function istVorhanden(p) {
  return p !== undefined && !p.deleted;
}

/**
 * @param {string} a
 * @param {string} b
 */
function vergleiche(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * @param {Record<string, string>} eintraege
 * @param {string} schluessel
 */
function ohneSchluessel(eintraege, schluessel) {
  return Object.fromEntries(Object.entries(eintraege).filter(([k]) => k !== schluessel));
}

/**
 * Bereinigt einen Namen und prüft ihn.
 * @param {string} name
 * @param {string} wer Für die Meldung, z. B. „Die Reise“.
 * @param {number} hoechstens
 */
function pruefeName(name, wer, hoechstens) {
  const bereinigt = name.replace(/\s+/g, ' ').trim();
  if (bereinigt === '') throw new KassenFehler(`${wer} braucht einen Namen.`);
  if (bereinigt.length > hoechstens) throw new KassenFehler(`Der Name ist zu lang (höchstens ${hoechstens} Zeichen).`);
  return bereinigt;
}

/** @param {string[]} namen */
function pruefeEindeutig(namen) {
  const gesehen = new Set();
  for (const name of namen) {
    const schluessel = name.toLocaleLowerCase('de');
    if (gesehen.has(schluessel)) throw new KassenFehler(`Den Namen „${name}“ gibt es in der Reise doppelt.`);
    gesehen.add(schluessel);
  }
}

/**
 * Ob einer Ausgabe der Betrag noch fehlt. Eine Zahlung über 0 gibt es nicht.
 * @param {Pick<Buchung, 'art' | 'betrag'>} b
 */
export function betragFehlt(b) {
  return b.art === 'ausgabe' && b.betrag === 0;
}

/**
 * Prüft einen Entwurf und gibt die zu speichernden Felder zurück.
 * @param {Entwurf & { konto?: string[] }} e
 * @param {Reise} reise
 * @returns {Omit<Buchung, keyof import('./eintraege.js').Kopf>}
 */
function pruefeEntwurf(e, reise) {
  if (!Number.isSafeInteger(e.betrag)) throw new KassenFehler('Der Betrag ist ungültig.');
  if (e.art === 'zahlung' && e.betrag <= 0) throw new KassenFehler('Der Betrag muss größer als 0 sein.');
  if (e.betrag < 0) throw new KassenFehler('Der Betrag darf nicht kleiner als 0 sein.');
  if (!istKalendertag(e.datum)) throw new KassenFehler('Das Datum ist ungültig.');
  const zeit = e.zeit ?? '';
  if (zeit !== '' && !istUhrzeit(zeit)) throw new KassenFehler('Die Uhrzeit ist ungültig.');
  const beschreibung = e.beschreibung.replace(/\s+/g, ' ').trim();
  if (beschreibung.length > 100) throw new KassenFehler('Die Beschreibung ist zu lang (höchstens 100 Zeichen).');
  if (!reise.personenIds.includes(e.bezahltVon)) throw new KassenFehler('Wer bezahlt hat, gehört nicht zur Reise.');
  if (e.fuerPersonen.length === 0) throw new KassenFehler('Bitte auswählen, für wen die Ausgabe war.');
  if (e.fuerPersonen.some((p) => !reise.personenIds.includes(p))) throw new KassenFehler('Eine ausgewählte Person gehört nicht zur Reise.');
  if (e.art === 'zahlung') {
    if (e.fuerPersonen.length === 1 && !e.konto && e.fuerPersonen[0] === e.bezahltVon) throw new KassenFehler('Eine Zahlung an sich selbst ergibt keinen Sinn.');
  }
  const waehrung = e.waehrung ?? reise.basiswaehrung;
  pruefeWaehrung(waehrung);
  const kurs = waehrung === reise.basiswaehrung ? '1' : e.kurs;
  if (!kurs) throw new KassenFehler(`Der Kurs fehlt. Bitte eingeben, wie viel ${waehrung} 1 ${reise.basiswaehrung} kostet.`);
  const betragBasis = inBasis(e.betrag, waehrung, kurs, reise.basiswaehrung);
  return {
    reiseId: reise.id,
    art: e.art,
    datum: e.datum,
    zeit,
    beschreibung,
    betrag: e.betrag,
    waehrung,
    kurs,
    betragBasis,
    bezahltVon: e.bezahltVon,
    ...('konto' in e ? { konto: e.konto } : {}),
    fuerPersonen: reise.personenIds.filter((p) => e.fuerPersonen.includes(p)),
  };
}

/**
 * Rechnet in die Basiswährung um und macht aus Fehlern der Umrechnung Meldungen für die Oberfläche.
 * @param {number} betrag
 * @param {string} waehrung
 * @param {string} kurs
 * @param {string} basis
 */
function inBasis(betrag, waehrung, kurs, basis) {
  let ergebnis;
  try {
    ergebnis = umrechnen(betrag, waehrung, kurs, basis);
  } catch (fehler) {
    if (fehler instanceof GeldFehler) throw new KassenFehler(fehler.message);
    throw fehler;
  }
  if (ergebnis === 0 && betrag !== 0) throw new KassenFehler(`Der Betrag ist umgerechnet weniger als ${betragAnzeigen(1, basis)}.`);
  return ergebnis;
}

/** @param {string} code */
function pruefeWaehrung(code) {
  if (!istWaehrung(code)) throw new KassenFehler(`Die Währung „${code}“ ist unbekannt.`);
}
