// @ts-check
/**
 * Rechenkern der Reisekasse: Aufteilung, Salden und Ausgleich.
 * Alle Beträge sind ganze Zahlen in der kleinsten Einheit der Basiswährung (R1).
 */

/**
 * Was die Berechnung von einer Ausgabe oder Zahlung braucht.
 * Bei einer Zahlung ist `bezahltVon` der Überweisende und `fuerPersonen` enthält den Empfänger; ging sie an das gemeinsame
 * Konto, alle seine Inhaber.
 * @typedef {object} Buchung
 * @property {string} id
 * @property {string} createdAt Anlagezeit als ISO-Text in UTC; bestimmt die Reihenfolge beim Verteilen der Restcents (R4).
 * @property {string} reiseId
 * @property {'ausgabe' | 'zahlung'} art
 * @property {number} betragBasis Betrag in der Basiswährung der Reise.
 * @property {string} bezahltVon
 * @property {readonly string[]} [konto] Vom gemeinsamen Konto dieser Inhaber bezahlt, siehe `zahlerVon`.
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

/**
 * Überweisung zum Ausgleich, bei der `null` für das gemeinsame Konto steht.
 * @typedef {{ von: string | null, an: string | null, betrag: number }} KontoUeberweisung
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
 * Wer eine Buchung bezahlt hat: eine Person oder alle Inhaber des gemeinsamen Kontos, zu gleichen Teilen (R14).
 * Zahlt das Konto, ist `bezahltVon` immer der erste Inhaber. Steht dort jemand anderes, hat eine ältere Fassung der App, die
 * `konto` nicht kennt, den Zahler geändert; dann gilt `bezahltVon`.
 * @param {Pick<Buchung, 'bezahltVon' | 'konto'>} buchung
 * @returns {readonly string[]}
 */
export function zahlerVon({ bezahltVon, konto }) {
  return konto?.[0] === bezahltVon ? konto : [bezahltVon];
}

/**
 * Anteil eines Inhabers am gemeinsamen Konto in Worten.
 * @param {number} inhaber
 */
export function teilVon(inhaber) {
  return inhaber === 2 ? 'Hälfte' : `1/${inhaber}`;
}

/**
 * Verteilt einen Betrag gleichmäßig. Restcents bekommt, wer bisher am wenigsten zu viel getragen hat,
 * bei Gleichstand die ersten Personen in der Reihenfolge der Reise (R4).
 * @param {number} betrag
 * @param {readonly string[]} fuerPersonen
 * @param {readonly string[]} reihenfolge Personen der Reise in ihrer festen Reihenfolge.
 * @param {ReadonlyMap<string, bigint>} [zuVielGetragen] Bisherige Abweichung vom genauen Anteil je Person, in beliebiger Einheit.
 * @returns {Map<string, number>} Anteil je Person, in der Reihenfolge der Reise.
 */
export function anteileBerechnen(betrag, fuerPersonen, reihenfolge, zuVielGetragen = new Map()) {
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
  const abweichung = (/** @type {string} */ p) => zuVielGetragen.get(p) ?? 0n;
  // Sortieren ist stabil: bei Gleichstand bleibt die Reihenfolge der Reise.
  const nachAbweichung = [...geordnet].sort((a, b) => (abweichung(a) < abweichung(b) ? -1 : abweichung(a) > abweichung(b) ? 1 : 0));
  const mitRestcent = new Set(nachAbweichung.slice(0, rest));
  return new Map(geordnet.map((p) => [p, vorzeichen * (grundanteil + (mitRestcent.has(p) ? 1 : 0)) || 0]));
}

/**
 * Anteile aller Buchungen einer Reise. Die Restcents gleichen sich über die Buchungen hinweg aus, damit sie sich nicht
 * immer bei denselben Personen sammeln (R4). Es zählt die Reihenfolge des Anlegens, nicht die der Liste: So rechnet jedes
 * Gerät gleich, und eine neue Ausgabe ändert die Anteile der bisherigen nicht. Gelöschtes zählt nicht (R8).
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly Buchung[]} buchungen
 * @returns {Map<string, Map<string, number>>} Je Buchung (ID) der Anteil je Person, in der Reihenfolge der Reise.
 */
export function anteileAllerBuchungen(reise, buchungen) {
  return new Map([...aufteilen(reise, buchungen)].map(([id, { anteile }]) => [id, anteile]));
}

/**
 * Teilt jede Buchung auf: wer wie viel trägt und wer wie viel bezahlt hat. Bezahlt das gemeinsame Konto, bekommt den Restcent
 * gutgeschrieben, wer bisher am meisten zu viel getragen hat; so gleichen sich auch diese Restcents aus (R4, R14).
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly Buchung[]} buchungen
 * @returns {Map<string, { anteile: Map<string, number>, bezahlt: Map<string, number> }>}
 */
function aufteilen(reise, buchungen) {
  const gueltig = buchungen
    .filter((b) => !b.deleted && b.reiseId === reise.id)
    .sort((a, b) => vergleiche(a.createdAt, b.createdAt) || vergleiche(a.id, b.id));
  // Die Abweichung vom genauen Anteil ist ein Bruch. Auf einem gemeinsamen Nenner bleibt sie eine ganze Zahl (R1).
  const nenner = [...new Set(gueltig.flatMap((b) => [b.fuerPersonen.length, zahlerVon(b).length]))].filter((n) => n > 0).reduce((k, n) => kgv(k, BigInt(n)), 1n);
  /** @type {Map<string, bigint>} */
  const zuVielGetragen = new Map();
  /** @type {Map<string, { anteile: Map<string, number>, bezahlt: Map<string, number> }>} */
  const ergebnis = new Map();
  for (const b of gueltig) {
    const anteile = anteileBerechnen(b.betragBasis, b.fuerPersonen, reise.personenIds, zuVielGetragen);
    const genau = (BigInt(b.betragBasis) * nenner) / BigInt(b.fuerPersonen.length);
    for (const [p, anteil] of anteile) zuVielGetragen.set(p, (zuVielGetragen.get(p) ?? 0n) + BigInt(anteil) * nenner - genau);
    const zahler = zahlerVon(b);
    let bezahlt = new Map([[b.bezahltVon, b.betragBasis]]);
    if (zahler.length > 1) {
      bezahlt = anteileBerechnen(b.betragBasis, zahler, reise.personenIds, new Map([...zuVielGetragen].map(([p, wert]) => [p, -wert])));
      const genauBezahlt = (BigInt(b.betragBasis) * nenner) / BigInt(zahler.length);
      for (const [p, betrag] of bezahlt) zuVielGetragen.set(p, (zuVielGetragen.get(p) ?? 0n) - (BigInt(betrag) * nenner - genauBezahlt));
    }
    ergebnis.set(b.id, { anteile, bezahlt });
  }
  return ergebnis;
}

/**
 * @param {string} a
 * @param {string} b
 */
function vergleiche(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Kleinstes gemeinsames Vielfaches.
 * @param {bigint} a
 * @param {bigint} b
 */
function kgv(a, b) {
  let [x, y] = [a, b];
  while (y !== 0n) [x, y] = [y, x % y];
  return (a / x) * b;
}

/**
 * Saldo je Person: bezahlt minus eigener Anteil (R5). Zahlungen zählen mit (R7), Gelöschtes nicht (R8).
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly Buchung[]} buchungen
 * @returns {Map<string, number>} Saldo je Person der Reise, in ihrer Reihenfolge.
 */
export function saldenBerechnen(reise, buchungen) {
  const salden = new Map(reise.personenIds.map((p) => [p, 0]));
  for (const { anteile, bezahlt } of aufteilen(reise, buchungen).values()) {
    for (const [person, betrag] of bezahlt) {
      const bisher = salden.get(person);
      if (bisher === undefined) throw new RechenFehler('Wer bezahlt hat, gehört nicht zur Reise.');
      salden.set(person, bisher + betrag);
    }
    for (const [person, anteil] of anteile) salden.set(person, (salden.get(person) ?? 0) - anteil);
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
  const aufgeteilt = aufteilen(reise, buchungen);
  for (const b of buchungen) {
    const teil = aufgeteilt.get(b.id);
    if (!teil) continue;
    const anteil = teil.anteile.get(personId) ?? 0;
    const gezahlt = teil.bezahlt.get(personId) ?? 0;
    if (b.art === 'ausgabe') {
      if (gezahlt > 0) bezahlt.push({ buchung: b, betrag: gezahlt });
      if (anteil > 0) verbraucht.push({ buchung: b, betrag: anteil });
    } else {
      const betrag = gezahlt - anteil;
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
 * Ausgleich über das gemeinsame Konto (R14): Die Inhaber zählen nach außen als einer. `innen` ist, was danach unter ihnen offen
 * bleibt, weil einer von ihnen selbst mehr bezahlt hat. Dafür wird nachgerechnet, wie es nach den Überweisungen aussähe;
 * nur so stimmen auch die Restcents.
 * @param {{ id: string, personenIds: readonly string[] }} reise
 * @param {readonly Buchung[]} buchungen
 * @param {readonly string[]} inhaber
 * @returns {{ ueberweisungen: KontoUeberweisung[], innen: Ueberweisung[] }}
 */
export function ausgleichMitKonto(reise, buchungen, inhaber) {
  const [erster] = inhaber;
  if (erster === undefined) throw new RechenFehler('Das gemeinsame Konto gehört niemandem.');
  // Der erste Inhaber steht nach außen für das Konto.
  /** @type {Map<string, number>} */
  const nachAussen = new Map();
  for (const [person, saldo] of saldenBerechnen(reise, buchungen)) {
    const wer = inhaber.includes(person) ? erster : person;
    nachAussen.set(wer, (nachAussen.get(wer) ?? 0) + saldo);
  }
  const aussen = ausgleichBerechnen(nachAussen, reise.personenIds);
  const danach = aussen.map((u, i) => ({
    id: `~${i}`,
    // Hinter jeder echten Buchung, damit sich deren Restcents nicht verschieben.
    createdAt: `~${String(i).padStart(6, '0')}`,
    reiseId: reise.id,
    art: /** @type {const} */ ('zahlung'),
    betragBasis: u.betrag,
    bezahltVon: u.von,
    ...(u.von === erster ? { konto: inhaber } : {}),
    fuerPersonen: u.an === erster ? inhaber : [u.an],
    deleted: false,
  }));
  return {
    ueberweisungen: aussen.map((u) => ({ von: u.von === erster ? null : u.von, an: u.an === erster ? null : u.an, betrag: u.betrag })),
    innen: ausgleichBerechnen(saldenBerechnen(reise, [...buchungen, ...danach]), reise.personenIds),
  };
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
