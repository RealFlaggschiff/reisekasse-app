// @ts-check
/**
 * Rechenkern der Reisekasse: Aufteilung, Salden und Ausgleich.
 * Alle Beträge sind ganze Zahlen in der kleinsten Einheit der Basiswährung (R1).
 */

/**
 * Was die Berechnung von einer Ausgabe oder Zahlung braucht.
 * Bei einer Zahlung ist `bezahltVon` der Überweisende und `fuerPersonen` enthält genau den Empfänger.
 * @typedef {object} Buchung
 * @property {string} reiseId
 * @property {'ausgabe' | 'zahlung'} art
 * @property {number} betragBasis Betrag in der Basiswährung der Reise.
 * @property {string} bezahltVon
 * @property {readonly string[]} fuerPersonen
 * @property {boolean} deleted
 */

/**
 * Eine vorgeschlagene Überweisung zum Ausgleich.
 * @typedef {object} Ueberweisung
 * @property {string} von
 * @property {string} an
 * @property {number} betrag
 */

/** Fehler in den Eingaben der Berechnung, mit verständlicher Meldung. */
export class RechenFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'RechenFehler';
  }
}

/** Bis zu so vielen Personen mit offenem Saldo wird der Ausgleich exakt gesucht. */
const EXAKT_BIS = 15;

/** @param {number} betrag */
function pruefeBetrag(betrag) {
  if (!Number.isSafeInteger(betrag)) {
    throw new RechenFehler(`Betrag ${betrag} ist keine ganze Zahl in Cent.`);
  }
}

/**
 * Verteilt einen Betrag gleichmäßig. Restcents bekommen die ersten Personen in der Reihenfolge der Reise (R4).
 * @param {number} betrag
 * @param {readonly string[]} fuerPersonen
 * @param {readonly string[]} reihenfolge Personen der Reise in ihrer festen Reihenfolge.
 * @returns {Map<string, number>} Anteil je Person, in der Reihenfolge der Reise.
 */
export function anteileBerechnen(betrag, fuerPersonen, reihenfolge) {
  pruefeBetrag(betrag);
  if (fuerPersonen.length === 0) throw new RechenFehler('Die Ausgabe ist für niemanden.');
  if (new Set(fuerPersonen).size !== fuerPersonen.length) throw new RechenFehler('Eine Person ist doppelt ausgewählt.');
  for (const person of fuerPersonen) {
    if (!reihenfolge.includes(person)) throw new RechenFehler('Eine ausgewählte Person gehört nicht zur Reise.');
  }
  const geordnet = reihenfolge.filter((p) => fuerPersonen.includes(p));
  const vorzeichen = betrag < 0 ? -1 : 1;
  const betragOhneVorzeichen = Math.abs(betrag);
  const grundanteil = Math.floor(betragOhneVorzeichen / geordnet.length);
  const rest = betragOhneVorzeichen - grundanteil * geordnet.length;
  return new Map(geordnet.map((p, i) => [p, vorzeichen * (grundanteil + (i < rest ? 1 : 0)) || 0]));
}

/**
 * Saldo je Person: bezahlt minus eigener Anteil (R5). Zahlungen zählen mit (R7), Gelöschtes nicht (R8).
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly Buchung[]} buchungen
 * @returns {Map<string, number>} Saldo je Person der Reise, in ihrer Reihenfolge.
 */
export function saldenBerechnen(reise, buchungen) {
  const salden = new Map(reise.personenIds.map((p) => [p, 0]));
  for (const b of buchungen) {
    if (b.deleted || b.reiseId !== reise.id) continue;
    const bisher = salden.get(b.bezahltVon);
    if (bisher === undefined) throw new RechenFehler('Wer bezahlt hat, gehört nicht zur Reise.');
    pruefeBetrag(b.betragBasis);
    salden.set(b.bezahltVon, bisher + b.betragBasis);
    for (const [person, anteil] of anteileBerechnen(b.betragBasis, b.fuerPersonen, reise.personenIds)) {
      salden.set(person, (salden.get(person) ?? 0) - anteil);
    }
  }
  return salden;
}

/**
 * Ein Einzelposten zum Saldo einer Person.
 * @template {Buchung} B
 * @typedef {{ buchung: B, betrag: number }} Posten
 */

/**
 * Zerlegt den Saldo einer Person in Einzelposten, damit er sich nachrechnen lässt (R5):
 * bezahlte Ausgaben, ihr Anteil an Ausgaben und Zahlungen (geleistet positiv, erhalten negativ).
 * Die Posten behalten die Reihenfolge der übergebenen Buchungen. Anteile wie in `saldenBerechnen` (R4).
 * @template {Buchung} B
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly B[]} buchungen
 * @param {string} personId
 */
export function saldoZerlegen(reise, buchungen, personId) {
  if (!reise.personenIds.includes(personId)) throw new RechenFehler('Die Person gehört nicht zur Reise.');
  /** @type {Posten<B>[]} */
  const bezahlt = [];
  /** @type {Posten<B>[]} */
  const verbraucht = [];
  /** @type {Posten<B>[]} */
  const zahlungen = [];
  for (const b of buchungen) {
    if (b.deleted || b.reiseId !== reise.id) continue;
    pruefeBetrag(b.betragBasis);
    const anteil = anteileBerechnen(b.betragBasis, b.fuerPersonen, reise.personenIds).get(personId) ?? 0;
    if (b.art === 'ausgabe') {
      if (b.bezahltVon === personId) bezahlt.push({ buchung: b, betrag: b.betragBasis });
      if (anteil > 0) verbraucht.push({ buchung: b, betrag: anteil });
    } else {
      const betrag = (b.bezahltVon === personId ? b.betragBasis : 0) - anteil;
      if (betrag !== 0) zahlungen.push({ buchung: b, betrag });
    }
  }
  /** @param {Posten<B>[]} posten */
  const summe = (posten) => posten.reduce((s, p) => s + p.betrag, 0);
  const [summeBezahlt, summeVerbraucht, summeZahlungen] = [summe(bezahlt), summe(verbraucht), summe(zahlungen)];
  return { bezahlt, verbraucht, zahlungen, summeBezahlt, summeVerbraucht, summeZahlungen, saldo: summeBezahlt - summeVerbraucht + summeZahlungen };
}

/**
 * Summe aller Ausgaben der Reise ohne Zahlungen und ohne Gelöschtes.
 * @param {{ id: string }} reise
 * @param {readonly Buchung[]} buchungen
 */
export function ausgabenSumme(reise, buchungen) {
  return buchungen
    .filter((b) => !b.deleted && b.art === 'ausgabe' && b.reiseId === reise.id)
    .reduce((summe, b) => summe + b.betragBasis, 0);
}

/**
 * Überweisungen, mit denen alle Salden auf null kommen, mit möglichst wenigen Überweisungen (R6).
 * Exakt: Die Personen werden in möglichst viele Gruppen geteilt, die sich unter sich ausgleichen;
 * jede Gruppe braucht dann eine Überweisung weniger, als sie Personen hat.
 * Bei sehr großen Gruppen gilt alles als eine Gruppe; das gleicht immer vollständig aus.
 * @param {ReadonlyMap<string, number>} salden
 * @param {readonly string[]} reihenfolge
 * @returns {Ueberweisung[]} sortiert nach Überweisendem, dann Empfänger in der Reihenfolge der Reise.
 */
export function ausgleichBerechnen(salden, reihenfolge) {
  let summe = 0;
  for (const wert of salden.values()) {
    pruefeBetrag(wert);
    summe += wert;
  }
  if (summe !== 0) throw new RechenFehler('Die Salden gehen nicht auf.');

  const rang = (/** @type {string} */ p) => {
    const i = reihenfolge.indexOf(p);
    return i === -1 ? reihenfolge.length : i;
  };
  const offen = [...salden.entries()]
    .filter(([, wert]) => wert !== 0)
    .sort(([a], [b]) => rang(a) - rang(b) || (a < b ? -1 : a > b ? 1 : 0));

  const gruppen = offen.length <= EXAKT_BIS ? inNullGruppenTeilen(offen) : [offen];
  /** @type {Ueberweisung[]} */
  const ergebnis = [];
  for (const gruppe of gruppen) ergebnis.push(...gruppeAusgleichen(gruppe, rang));
  return ergebnis.sort((x, y) => rang(x.von) - rang(y.von) || rang(x.an) - rang(y.an));
}

/**
 * Teilt die Personen in möglichst viele Gruppen, deren Salden jeweils null ergeben.
 * Dynamische Programmierung über alle Teilmengen; nur für kleine Anzahlen geeignet.
 * @param {[string, number][]} offen
 * @returns {[string, number][][]}
 */
function inNullGruppenTeilen(offen) {
  const n = offen.length;
  const alle = (1 << n) - 1;
  const summen = new Float64Array(alle + 1);
  const besteAnzahl = new Int8Array(alle + 1);
  for (let maske = 1; maske <= alle; maske++) {
    const niedrigstes = maske & -maske;
    const index = 31 - Math.clz32(niedrigstes);
    summen[maske] = (summen[maske ^ niedrigstes] ?? 0) + (offen[index]?.[1] ?? 0);
    let beste = 0;
    for (let i = 0; i < n; i++) {
      if (maske & (1 << i)) beste = Math.max(beste, besteAnzahl[maske ^ (1 << i)] ?? 0);
    }
    besteAnzahl[maske] = beste + (summen[maske] === 0 ? 1 : 0);
  }

  // Eine Reihenfolge rückwärts aufbauen, in der jede Gruppe ein Abschnitt mit Summe null ist.
  /** @type {number[]} */
  const rueckwaerts = [];
  let maske = alle;
  while (maske !== 0) {
    const nullsumme = summen[maske] === 0 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const ohne = maske ^ (1 << i);
      if (maske & (1 << i) && (besteAnzahl[ohne] ?? 0) + nullsumme === besteAnzahl[maske]) {
        rueckwaerts.push(i);
        maske = ohne;
        break;
      }
    }
  }

  /** @type {[string, number][][]} */
  const gruppen = [];
  /** @type {[string, number][]} */
  let aktuell = [];
  let laufend = 0;
  for (const i of rueckwaerts.reverse()) {
    const eintrag = offen[i];
    if (!eintrag) continue;
    aktuell.push(eintrag);
    laufend += eintrag[1];
    if (laufend === 0) {
      gruppen.push(aktuell);
      aktuell = [];
    }
  }
  return gruppen;
}

/**
 * Gleicht eine Gruppe aus: Immer zahlt, wer am meisten schuldet, an den, der am meisten bekommt.
 * Jede Überweisung bringt mindestens eine Person auf null, also höchstens Gruppengröße − 1 Überweisungen.
 * @param {[string, number][]} gruppe
 * @param {(person: string) => number} rang
 * @returns {Ueberweisung[]}
 */
function gruppeAusgleichen(gruppe, rang) {
  const stand = gruppe.map(([person, wert]) => ({ person, wert }));
  /** @type {Ueberweisung[]} */
  const ergebnis = [];
  const vor = (/** @type {{ person: string, wert: number }} */ a, /** @type {{ person: string, wert: number }} */ b) =>
    rang(a.person) - rang(b.person);
  for (;;) {
    const schuldner = stand.filter((s) => s.wert < 0).sort((a, b) => a.wert - b.wert || vor(a, b))[0];
    const glaeubiger = stand.filter((s) => s.wert > 0).sort((a, b) => b.wert - a.wert || vor(a, b))[0];
    if (!schuldner || !glaeubiger) return ergebnis;
    const betrag = Math.min(-schuldner.wert, glaeubiger.wert);
    ergebnis.push({ von: schuldner.person, an: glaeubiger.person, betrag });
    schuldner.wert += betrag;
    glaeubiger.wert -= betrag;
  }
}
