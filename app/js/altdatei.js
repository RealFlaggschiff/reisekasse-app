// @ts-check
/**
 * Import aus der alten App (7a, 7b): liest ihren XML-Export, prüft ihn und schlägt Währungen und Reisenamen vor.
 * Alles bleibt auf dem Gerät. Die Datei kommt von außen: Kaputte Buchungen werden übersprungen und gemeldet, nie geraten.
 */
import { istKalendertag } from './datum.js';
import { GeldFehler, kursAusZahl, waehrungen, waehrungenSuchen } from './geld.js';
import { beschreibungVergleichbar } from './kategorien.js';

/**
 * Inhalt der Datei, wie er dasteht. `wert` ist der Kurs zum Euro, `zeitpunkt` ein englisches Datum mit AM oder PM,
 * `fuer` ist leer, wenn die Ausgabe für alle gilt.
 * @typedef {object} AltRoh
 * @property {string} basis
 * @property {{ name: string, wert: string }[]} waehrungen
 * @property {string[]} personen
 * @property {{ von: string, text: string, betrag: string, waehrung: string, zeitpunkt: string, art: string, fuer: string[] }[]} buchungen
 */

/**
 * Eine brauchbare Ausgabe. `betrag` ist eine Dezimalzahl mit Punkt: Wie viele Nachkommastellen gelten, steht erst fest,
 * wenn der Nutzer `waehrung` (ein freier Name) einer echten Währung zugeordnet hat. `kurs` wie in der Reise (R3).
 * @typedef {{ von: string, fuer: string[], beschreibung: string, betrag: string, waehrung: string, kurs: string, datum: string, zeit: string }} AltBuchung
 */

/**
 * @typedef {object} Altdatei
 * @property {string} basis Name der Basiswährung in der alten App.
 * @property {{ name: string, kurs: string }[]} waehrungen Benutzte Währungen ohne die Basiswährung.
 * @property {string[]} personen
 * @property {AltBuchung[]} buchungen
 * @property {{ beschreibung: string, grund: string }[]} uebersprungen
 * @property {number} gekuerzt So viele Beschreibungen waren zu lang.
 */

/** Größer wird ein Export auch nach einer langen Reise nicht. */
const HOECHSTENS_ZEICHEN = 10_000_000;
const HOECHSTENS_BESCHREIBUNG = 100;
const HOECHSTENS_REISENAME = 60;
/** Bei dieser Art ist eine Buchung eine Ausgabe; andere Arten kennt der Import nicht. */
const ART_AUSGABE = '0';
const MONATE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Fehler beim Lesen des Exports, mit Meldung für die Oberfläche. */
export class ImportFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'ImportFehler';
  }
}

/**
 * Liest die XML-Datei mit dem Parser des Browsers, noch ohne den Inhalt zu prüfen.
 * @param {string} text
 * @returns {AltRoh}
 */
export function altdateiAuslesen(text) {
  if (text.length > HOECHSTENS_ZEICHEN) throw new ImportFehler('Die Datei ist zu groß für einen Export der alten App.');
  const keine = () => new ImportFehler('Diese Datei ist kein Export der alten App.');
  // Der Export hat nie eine DTD; über eigene Entitäten ließe sich der Speicher füllen.
  if (/<!DOCTYPE/i.test(text)) throw keine();
  const dokument = new DOMParser().parseFromString(text, 'application/xml');
  const wurzel = dokument.documentElement;
  if (!wurzel || wurzel.nodeName !== 'Datapool' || dokument.querySelector('parsererror')) throw keine();
  const wert = (/** @type {Element | null} */ e, /** @type {string} */ name) => e?.getAttribute(name) ?? '';
  const alle = (/** @type {string} */ auswahl) => [...wurzel.querySelectorAll(auswahl)];
  return {
    basis: wert(wurzel.querySelector('Currencies'), 'BasicCurrency'),
    waehrungen: alle('Currencies > Currency').map((e) => ({ name: wert(e, 'Name'), wert: wert(e, 'EuroValue') })),
    personen: alle('Crew > Crewmember').map((e) => wert(e, 'Name')),
    buchungen: alle('Transactions > Transaction').map((e) => ({
      von: wert(e, 'Crewmember'),
      text: wert(e, 'Reason'),
      betrag: wert(e, 'Ammount'),
      waehrung: wert(e, 'Currency'),
      zeitpunkt: wert(e, 'Date'),
      art: wert(e, 'Type'),
      fuer: [...e.querySelectorAll('Receiver')].map((r) => wert(r, 'Crewmember')),
    })),
  };
}

/**
 * @param {AltRoh} roh
 * @returns {Altdatei}
 */
export function altdateiPruefen(roh) {
  const basis = bereinigt(roh.basis);
  if (basis === '') throw new ImportFehler('In der Datei fehlt die Basiswährung.');
  const personen = roh.personen.map(bereinigt);
  if (personen.length === 0) throw new ImportFehler('Die Datei enthält keine Personen.');
  if (personen.includes('')) throw new ImportFehler('In der Datei steht eine Person ohne Namen.');
  const doppelt = personen.find((p, i) => personen.findIndex((q) => q.toLocaleLowerCase('de') === p.toLocaleLowerCase('de')) !== i);
  if (doppelt) throw new ImportFehler(`Die Person „${doppelt}“ steht doppelt in der Datei.`);
  if (roh.buchungen.length === 0) throw new ImportFehler('Die Datei enthält keine Ausgaben.');

  const kurse = kurseZurBasis(roh, basis);
  /** @type {AltBuchung[]} */
  const buchungen = [];
  /** @type {Altdatei['uebersprungen']} */
  const uebersprungen = [];
  let gekuerzt = 0;
  for (const b of roh.buchungen) {
    const text = bereinigt(b.text);
    const von = bereinigt(b.von);
    const fuer = b.fuer.map(bereinigt);
    const waehrung = bereinigt(b.waehrung);
    const betrag = dezimalText(b.betrag);
    const wann = zeitpunktLesen(b.zeitpunkt);
    const kurs = kurse.get(waehrung);
    const fremd = [von, ...fuer].find((p) => !personen.includes(p));

    let grund = '';
    if (b.art !== ART_AUSGABE) grund = `Unbekannte Art „${b.art}“`;
    else if (fremd !== undefined) grund = `„${fremd}“ gehört nicht zur Reise`;
    else if (betrag === null) grund = `Betrag „${b.betrag}“ ist ungültig`;
    else if (wann === null) grund = `Datum „${b.zeitpunkt}“ ist nicht lesbar`;
    else if (kurs === undefined) grund = `Währung „${waehrung}“ ist unbekannt`;
    else if (kurs === null) grund = `Kurs von „${waehrung}“ zu „${basis}“ fehlt oder ist ungültig`;
    if (grund !== '' || betrag === null || wann === null || !kurs) {
      uebersprungen.push({ beschreibung: text, grund });
      continue;
    }
    if (text.length > HOECHSTENS_BESCHREIBUNG) gekuerzt++;
    buchungen.push({
      von,
      fuer: fuer.length === 0 ? [...personen] : personen.filter((p) => fuer.includes(p)),
      beschreibung: text.length > HOECHSTENS_BESCHREIBUNG ? `${abgeschnitten(text, HOECHSTENS_BESCHREIBUNG - 1)}…` : text,
      betrag,
      waehrung,
      kurs,
      ...wann,
    });
  }

  const benutzt = new Set(buchungen.map((b) => b.waehrung));
  return {
    basis,
    waehrungen: [...kurse].flatMap(([name, kurs]) => (kurs !== null && name !== basis && benutzt.has(name) ? [{ name, kurs }] : [])),
    personen,
    buchungen,
    uebersprungen,
    gekuerzt,
  };
}

/**
 * Echte Währung zu einem frei vergebenen Namen („Dollar“, „฿“). Leer, wenn mehrere passen: dann fragt die App.
 * @param {string} name
 * @returns {string} Code oder leer
 */
export function waehrungVorschlagen(name) {
  const gesucht = bereinigt(name);
  // Zeichen und Namen, bei denen eine Währung gemeint ist, obwohl mehrere passen.
  /** @type {Record<string, string>} */
  const ueblich = {
    euro: 'EUR', dollar: 'USD', us$: 'USD', pfund: 'GBP', franken: 'CHF', lira: 'TRY', q: 'GTQ',
    '€': 'EUR', $: 'USD', '£': 'GBP', 'fr.': 'CHF', '฿': 'THB', '¥': 'JPY', '₫': 'VND', '₹': 'INR', '₺': 'TRY', '₩': 'KRW', zł: 'PLN', kč: 'CZK', ft: 'HUF',
  };
  const klein = gesucht.toLowerCase();
  if (Object.hasOwn(ueblich, klein)) return ueblich[klein] ?? '';
  const genau = waehrungen(true).find((w) => w.code === gesucht.toUpperCase());
  if (genau) return genau.code;
  const woerter = (/** @type {string} */ text) => beschreibungVergleichbar(text.replaceAll('-', ' ')).split(' ');
  // Nur ganze Wörter: „Bar“ steckt auch in „Barbados“, gemeint ist das aber nicht. Heißt eine abgeschaffte
  // Währung wie die heutige („Türkische Lira (bis 2005)“), ist die heutige gemeint.
  const treffer = waehrungenSuchen(gesucht, true).filter((t) => {
    const imTreffer = woerter(`${t.name} ${t.suchwoerter}`);
    return !t.name.includes('(bis ') && woerter(gesucht).every((w) => imTreffer.includes(w));
  });
  return treffer.length === 1 ? (treffer[0]?.code ?? '') : '';
}

/**
 * Text, auf höchstens so viele Zeichen gekürzt, ohne ein Emoji zu zerschneiden: Eine Hälfte davon ist kein gültiger Text.
 * @param {string} text
 * @param {number} hoechstens
 */
export function abgeschnitten(text, hoechstens) {
  return text.slice(0, hoechstens).replace(/\p{Surrogate}$/u, '');
}

/**
 * Name der Reise aus dem Dateinamen „Trip_<Name>.xml“, den die alte App vergibt.
 * @param {string} dateiname
 */
export function reiseNameVorschlagen(dateiname) {
  const name = dateiname
    .replace(/\.xml$/i, '')
    .replace(/\s*\(\d+\)$/, '')
    .replace(/^trip_/i, '')
    .replace(/_/g, ' ');
  return abgeschnitten(bereinigt(name), HOECHSTENS_REISENAME).trim();
}

/**
 * Kurs jeder Währung zur Basiswährung; `null`, wenn er unbrauchbar ist. In der Datei stehen Kurse zum Euro.
 * Fehlt der Kurs der Basiswährung, ist er nur beim Euro selbst bekannt; sonst wird nie still 1:1 gerechnet (R3).
 * @param {AltRoh} roh
 * @param {string} basis
 * @returns {Map<string, string | null>}
 */
function kurseZurBasis(roh, basis) {
  const werte = new Map(roh.waehrungen.map((w) => [bereinigt(w.name), Number(w.wert || Number.NaN)]));
  const basisWert = werte.get(basis) ?? (waehrungVorschlagen(basis) === 'EUR' ? 1 : Number.NaN);
  /** @type {Map<string, string | null>} */
  const kurse = new Map([[basis, '1']]);
  for (const [name, wert] of werte) {
    if (name === basis || name === '') continue;
    try {
      // Geteilt entstehen endlose Stellen, auch schon in der Datei; zwölf gültige sind genauer als jeder Kurs.
      kurse.set(name, kursAusZahl(Number((wert / basisWert).toPrecision(12))));
    } catch (fehler) {
      if (!(fehler instanceof GeldFehler)) throw fehler;
      kurse.set(name, null);
    }
  }
  return kurse;
}

/**
 * Dezimalzahl ohne Exponent. Die alte App schreibt große Beträge als „1.25E7“. Die kürzeste Schreibweise der Zahl
 * ist genau der eingetippte Betrag, gerechnet wird damit hier nicht.
 * @param {string} text
 * @returns {string | null} null, wenn keine Zahl ab 0 dasteht; „0“ ist ein Platzhalter ohne Betrag
 */
function dezimalText(text) {
  if (!/^\d+(\.\d+)?(E-?\d+)?$/.test(text)) return null;
  const zahl = String(Number(text));
  return /^\d+(\.\d+)?$/.test(zahl) ? zahl : null;
}

/**
 * Liest „Jul 3, 2024 9:07:00 AM“. Neuere Android-Fassungen setzen ein Komma vor die Uhrzeit und ein schmales Leerzeichen vor AM.
 * @param {string} text
 * @returns {{ datum: string, zeit: string } | null}
 */
function zeitpunktLesen(text) {
  const t = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2}):\d{2}\s([AP])M$/.exec(text.trim());
  if (!t) return null;
  const [, monat = '', tag = '', jahr = '', stunde = '', minute = '', haelfte] = t;
  const stunde12 = Number(stunde);
  if (stunde12 < 1 || stunde12 > 12 || Number(minute) > 59) return null;
  const datum = `${jahr}-${String(MONATE.indexOf(monat) + 1).padStart(2, '0')}-${tag.padStart(2, '0')}`;
  if (!istKalendertag(datum)) return null;
  return { datum, zeit: `${String((stunde12 % 12) + (haelfte === 'P' ? 12 : 0)).padStart(2, '0')}:${minute}` };
}

/** @param {string} text */
function bereinigt(text) {
  return text.replace(/\s+/g, ' ').trim();
}
