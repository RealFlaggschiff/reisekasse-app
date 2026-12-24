// @ts-check
/**
 * Auswertung einer Reise (5c): wofür wie viel ausgegeben wurde, je Person und je Tag.
 * Nur Ausgaben, keine Zahlungen, alles in der Basiswährung (R7). Beträge sind ganze Zahlen (R1).
 */
import { anteileAllerBuchungen } from './berechnung.js';
import { kategorie, KATEGORIEN } from './kategorien.js';

/**
 * Was die Auswertung von einer Buchung braucht.
 * @typedef {import('./berechnung.js').Buchung & { datum: string, kategorie?: string }} AuswertungsBuchung
 */

/**
 * @typedef {object} Auswertung
 * @property {number} summe Alle Ausgaben.
 * @property {number} anzahl Anzahl der Ausgaben.
 * @property {{ id: string, summe: number, prozent: number, anzahl: number }[]} kategorien Nur Kategorien mit Ausgaben,
 *   die teuerste zuerst; die Prozente ergeben zusammen 100.
 * @property {{ personId: string, summe: number, kategorien: { id: string, summe: number }[] }[]} personen Verbrauch
 *   (eigene Anteile) je Person der Reise in ihrer Reihenfolge, je Person die teuerste Kategorie zuerst.
 * @property {{ datum: string, summe: number }[]} tage Von der ersten bis zur letzten Ausgabe, auch Tage ohne Ausgaben;
 *   bei mehr als `LUECKEN_BIS` Tagen nur die Tage mit Ausgaben.
 * @property {number} tageAnzahl Tage von der ersten bis zur letzten Ausgabe, beide mitgezählt.
 * @property {number} proTag Durchschnitt je Tag, kaufmännisch gerundet.
 * @property {number} proPerson Durchschnitt je Person der Reise, kaufmännisch gerundet.
 */

/** Längere Spannen sind fast immer ein Tippfehler im Datum; dann keine leeren Tage auffüllen. */
const LUECKEN_BIS = 400;

/** Reihenfolge der Kategorienliste, für gleiche Summen. */
const RANG = new Map(KATEGORIEN.map((k, i) => [k.id, i]));

/**
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly AuswertungsBuchung[]} buchungen
 * @returns {Auswertung}
 */
export function auswertungBerechnen(reise, buchungen) {
  const ausgaben = buchungen.filter((b) => !b.deleted && b.art === 'ausgabe' && b.reiseId === reise.id);
  const summe = ausgaben.reduce((s, b) => s + b.betragBasis, 0);

  /** @type {Map<string, { summe: number, anzahl: number }>} */
  const jeKategorie = new Map();
  /** @type {Map<string, Map<string, number>>} */
  const jePerson = new Map(reise.personenIds.map((p) => [p, new Map()]));
  /** @type {Map<string, number>} */
  const jeTag = new Map();

  // Mit allen Buchungen: Auch Zahlungen vom und an das gemeinsame Konto haben Restcents, sonst passten die Anteile nicht zum Saldo.
  const anteile = anteileAllerBuchungen(reise, buchungen);
  for (const b of ausgaben) {
    const id = kategorie(b.kategorie).id;
    const k = jeKategorie.get(id) ?? { summe: 0, anzahl: 0 };
    jeKategorie.set(id, { summe: k.summe + b.betragBasis, anzahl: k.anzahl + 1 });
    for (const [person, anteil] of anteile.get(b.id) ?? []) {
      const kategorien = jePerson.get(person);
      if (kategorien && anteil !== 0) kategorien.set(id, (kategorien.get(id) ?? 0) + anteil);
    }
    jeTag.set(b.datum, (jeTag.get(b.datum) ?? 0) + b.betragBasis);
  }

  const kategorienSortiert = sortiert([...jeKategorie].map(([id, k]) => ({ id, ...k })));
  const prozente = prozenteVerteilen(kategorienSortiert.map((k) => k.summe));
  const kategorien = kategorienSortiert.map((k, i) => ({ id: k.id, summe: k.summe, prozent: prozente[i] ?? 0, anzahl: k.anzahl }));

  const personen = [...jePerson].map(([personId, kategorienDerPerson]) => {
    const liste = sortiert([...kategorienDerPerson].map(([id, betrag]) => ({ id, summe: betrag })));
    return { personId, summe: liste.reduce((s, k) => s + k.summe, 0), kategorien: liste };
  });

  const tageMitAusgaben = [...jeTag.keys()].sort();
  const erster = tageMitAusgaben[0];
  const letzter = tageMitAusgaben[tageMitAusgaben.length - 1];
  const tageAnzahl = erster && letzter ? tageZwischen(erster, letzter) + 1 : 0;
  const alleTage = erster && tageAnzahl <= LUECKEN_BIS ? Array.from({ length: tageAnzahl }, (_, i) => tagPlus(erster, i)) : tageMitAusgaben;
  const tage = alleTage.map((datum) => ({ datum, summe: jeTag.get(datum) ?? 0 }));

  return {
    summe,
    anzahl: ausgaben.length,
    kategorien,
    personen,
    tage,
    tageAnzahl,
    proTag: gerundetGeteilt(summe, tageAnzahl),
    proPerson: gerundetGeteilt(summe, reise.personenIds.length),
  };
}

/**
 * Ganze Prozente, die zusammen genau 100 ergeben: erst abrunden, dann bekommen die größten Reste je einen Punkt,
 * bei gleichem Rest der weiter vorne stehende. Rechnet mit BigInt, damit auch sehr große Beträge exakt bleiben.
 * @param {readonly number[]} werte Nicht negative ganze Zahlen.
 * @returns {number[]}
 */
export function prozenteVerteilen(werte) {
  const gross = werte.map((w) => BigInt(w));
  const gesamt = gross.reduce((s, w) => s + w, 0n);
  if (gesamt === 0n) return werte.map(() => 0);
  const teile = gross.map((w, index) => ({ index, ganz: (w * 100n) / gesamt, rest: (w * 100n) % gesamt }));
  let fehlt = 100n - teile.reduce((s, t) => s + t.ganz, 0n);
  for (const t of [...teile].sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1))) {
    if (fehlt === 0n) break;
    t.ganz += 1n;
    fehlt -= 1n;
  }
  return teile.map((t) => Number(t.ganz));
}

/**
 * Teuerste zuerst, bei Gleichstand in der Reihenfolge der Kategorienliste.
 * @template {{ id: string, summe: number }} T
 * @param {T[]} liste
 * @returns {T[]}
 */
function sortiert(liste) {
  return liste.sort((a, b) => b.summe - a.summe || (RANG.get(a.id) ?? 0) - (RANG.get(b.id) ?? 0));
}

/**
 * Kaufmännisch gerundeter Quotient; durch 0 ergibt 0.
 * @param {number} zaehler Nicht negativ.
 * @param {number} nenner
 */
function gerundetGeteilt(zaehler, nenner) {
  if (nenner <= 0) return 0;
  const n = BigInt(nenner);
  return Number((2n * BigInt(zaehler) + n) / (2n * n));
}

/** @param {string} tag `JJJJ-MM-TT` */
function alsUtc(tag) {
  const [jahr, monat, tagImMonat] = tag.split('-').map(Number);
  return Date.UTC(jahr ?? 0, (monat ?? 1) - 1, tagImMonat ?? 1);
}

/**
 * @param {string} von
 * @param {string} bis
 */
function tageZwischen(von, bis) {
  return Math.round((alsUtc(bis) - alsUtc(von)) / 86_400_000);
}

/**
 * @param {string} tag
 * @param {number} tage
 */
function tagPlus(tag, tage) {
  return new Date(alsUtc(tag) + tage * 86_400_000).toISOString().slice(0, 10);
}
